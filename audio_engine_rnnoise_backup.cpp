
#include <jni.h>
#include <oboe/Oboe.h>
#include <cmath>
#include <atomic>
#include <memory>
#include <mutex>
#include <cstdint>
#include <algorithm>
#include <android/log.h>
#include <thread>
#include <chrono>
#include "rnnoise.h"
#define LOG_TAG "HearingAssistAudio"

#define LOG_INFO(...) \
    __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
static DenoiseState* rnnoiseState = nullptr;
constexpr int RNNOISE_FRAME_SIZE = 480;

static float rnnoiseInputFrame[RNNOISE_FRAME_SIZE]{};
static float rnnoiseOutputFrame[RNNOISE_FRAME_SIZE]{};

static int rnnoiseOutputPosition = RNNOISE_FRAME_SIZE;

static std::atomic<bool> noiseReductionEnabled{false};
static void logStreamInfo(
    const char* name,
    const std::shared_ptr<oboe::AudioStream>& stream
) {
    if (!stream) return;

    LOG_INFO(
        "%s | SampleRate=%d | Channels=%d | DeviceId=%d",
        name,
        stream->getSampleRate(),
        stream->getChannelCount(),
        stream->getDeviceId()
    );

    LOG_INFO(
        "%s | FramesPerBurst=%d | BufferCapacity=%d | BufferSize=%d",
        name,
        stream->getFramesPerBurst(),
        stream->getBufferCapacityInFrames(),
        stream->getBufferSizeInFrames()
    );

    LOG_INFO(
        "%s | SharingMode=%d | PerformanceMode=%d",
        name,
        static_cast<int>(stream->getSharingMode()),
        static_cast<int>(stream->getPerformanceMode())
    );
}

constexpr int32_t SAMPLE_RATE = 48000;
constexpr uint32_t BUFFER_SIZE = 4096;
constexpr uint32_t BUFFER_MASK = BUFFER_SIZE - 1;

static_assert((BUFFER_SIZE & BUFFER_MASK) == 0,
              "Buffer size must be a power of two");
static float processedAudioBuffer[BUFFER_SIZE]{};
static float dryAudioBuffer[BUFFER_SIZE]{};

static std::atomic<uint32_t> processedWriteIndex{0};
static std::atomic<uint32_t> processedReadIndex{0};

static std::atomic<bool> rnnoiseThreadRunning{false};
static std::thread rnnoiseThread;
static float audioBuffer[BUFFER_SIZE]{};
static std::atomic<uint32_t> writeIndex{0};
static std::atomic<uint32_t> readIndex{0};
static std::atomic<uint64_t> inputDroppedFrames{0};
static std::atomic<uint64_t> outputUnderrunFrames{0};
static std::atomic<uint32_t> maxBufferOccupancy{0};
static std::atomic<uint32_t> minBufferOccupancy{BUFFER_SIZE};
static std::atomic<uint64_t> outputFramesProcessed{0};
static std::atomic<uint64_t> startupUnderrunFrames{0};
static std::atomic<uint64_t> steadyUnderrunFrames{0};

static constexpr uint64_t STARTUP_FRAMES = 48000ULL * 3;
static std::mutex engineMutex;
static std::mutex gainUpdateMutex;

static std::shared_ptr<oboe::AudioStream> inputStream;
static std::shared_ptr<oboe::AudioStream> outputStream;

class AudioLimiter {
private:
    float envelope = 0.0f;
    float gain = 1.0f;

    const float threshold = 0.8f;
    const float release = 0.9995f;
    const float attack = 0.2f;
    const float gainRelease = 0.001f;

public:
    float process(float sample) {
        float peak = std::fabs(sample);

        if (peak > envelope) {
            envelope += attack * (peak - envelope);
        } else {
            envelope *= release;
        }

        float targetGain = 1.0f;

        if (envelope > threshold) {
            targetGain = threshold / envelope;
        }

        if (targetGain < gain) {
            gain += attack * (targetGain - gain);
        } else {
            gain += gainRelease * (targetGain - gain);
        }

        return sample * gain;
    }

    void reset() {
        envelope = 0.0f;
        gain = 1.0f;
    }
};

class BiquadFilter {
private:
    float b0 = 1.0f;
    float b1 = 0.0f;
    float b2 = 0.0f;
    float a1 = 0.0f;
    float a2 = 0.0f;

    float x1 = 0.0f;
    float x2 = 0.0f;
    float y1 = 0.0f;
    float y2 = 0.0f;

public:
    void configure(float frequency, float gainDb,
                   float q, float sampleRate) {

        if (frequency <= 0.0f ||
            frequency >= sampleRate / 2.0f ||
            q <= 0.0f) {
            return;
        }

        float A = std::pow(10.0f, gainDb / 40.0f);
        float w0 = 2.0f * 3.14159265359f *
                   frequency / sampleRate;

        float alpha = std::sin(w0) / (2.0f * q);
        float cosw0 = std::cos(w0);

        float a0 = 1.0f + alpha / A;

        b0 = (1.0f + alpha * A) / a0;
        b1 = (-2.0f * cosw0) / a0;
        b2 = (1.0f - alpha * A) / a0;

        a1 = (-2.0f * cosw0) / a0;
        a2 = (1.0f - alpha / A) / a0;
    }

    float process(float input) {
        float output =
            b0 * input +
            b1 * x1 +
            b2 * x2 -
            a1 * y1 -
            a2 * y2;

        x2 = x1;
        x1 = input;
        y2 = y1;
        y1 = output;

        return output;
    }

    void reset() {
        x1 = x2 = y1 = y2 = 0.0f;
    }
};

static constexpr int EQ_BAND_COUNT = 7;

static const float EQ_FREQUENCIES[EQ_BAND_COUNT] = {
    250.0f,
    500.0f,
    1000.0f,
    2000.0f,
    4000.0f,
    6000.0f,
    8000.0f
};

static std::atomic<float> requestedLeftGains[EQ_BAND_COUNT] = {
    0.0f, 0.0f, 3.0f, 0.0f, 0.0f, 0.0f, 0.0f
};

static std::atomic<float> requestedRightGains[EQ_BAND_COUNT] = {
    0.0f, 0.0f, 3.0f, 0.0f, 0.0f, 0.0f, 0.0f
};

static std::atomic<uint32_t> requestedGainVersion{0};
static uint32_t appliedGainVersion = 0;

static BiquadFilter leftEqFilters[EQ_BAND_COUNT];
static BiquadFilter rightEqFilters[EQ_BAND_COUNT];

static AudioLimiter leftLimiter;
static AudioLimiter rightLimiter;

static void configureEqualizer() {
    for (int i = 0; i < EQ_BAND_COUNT; i++) {
        leftEqFilters[i].configure(
            EQ_FREQUENCIES[i],
            requestedLeftGains[i].load(std::memory_order_relaxed),
            1.0f,
            SAMPLE_RATE
        );

        rightEqFilters[i].configure(
            EQ_FREQUENCIES[i],
            requestedRightGains[i].load(std::memory_order_relaxed),
            1.0f,
            SAMPLE_RATE
        );

        leftEqFilters[i].reset();
        rightEqFilters[i].reset();
    }

    appliedGainVersion =
        requestedGainVersion.load(std::memory_order_acquire);
}

static void applyPendingEqChanges() {
    uint32_t version =
        requestedGainVersion.load(std::memory_order_acquire);

    if ((version & 1u) != 0 || version == appliedGainVersion) {
        return;
    }

    float leftGains[EQ_BAND_COUNT];
    float rightGains[EQ_BAND_COUNT];

    for (int i = 0; i < EQ_BAND_COUNT; i++) {
        leftGains[i] = requestedLeftGains[i].load(
            std::memory_order_relaxed
        );

        rightGains[i] = requestedRightGains[i].load(
            std::memory_order_relaxed
        );
    }

    uint32_t confirmedVersion =
        requestedGainVersion.load(std::memory_order_acquire);

    if (version != confirmedVersion) {
        return;
    }

    for (int i = 0; i < EQ_BAND_COUNT; i++) {
        leftEqFilters[i].configure(
            EQ_FREQUENCIES[i],
            leftGains[i],
            1.0f,
            SAMPLE_RATE
        );

        rightEqFilters[i].configure(
            EQ_FREQUENCIES[i],
            rightGains[i],
            1.0f,
            SAMPLE_RATE
        );
    }

    appliedGainVersion = version;
}

static bool validateGains(JNIEnv* env, jfloatArray gains,
                          jfloat* values) {
    if (gains == nullptr ||
        env->GetArrayLength(gains) != EQ_BAND_COUNT) {
        return false;
    }

    env->GetFloatArrayRegion(
        gains,
        0,
        EQ_BAND_COUNT,
        values
    );

    if (env->ExceptionCheck()) {
        env->ExceptionClear();
        return false;
    }

    for (int i = 0; i < EQ_BAND_COUNT; i++) {
        if (!std::isfinite(values[i]) ||
            values[i] < -6.0f ||
            values[i] > 6.0f) {
            return false;
        }
    }

    return true;
}

static void publishGains(const jfloat* left,
                         const jfloat* right) {
    std::lock_guard<std::mutex> lock(gainUpdateMutex);

    requestedGainVersion.fetch_add(
        1,
        std::memory_order_acq_rel
    );

    for (int i = 0; i < EQ_BAND_COUNT; i++) {
        requestedLeftGains[i].store(
            left[i],
            std::memory_order_relaxed
        );

        requestedRightGains[i].store(
            right[i],
            std::memory_order_relaxed
        );
    }

    requestedGainVersion.fetch_add(
        1,
        std::memory_order_release
    );
}


static void runRnnoiseProcessing() {
    while (rnnoiseThreadRunning.load(std::memory_order_acquire)) {

        if (rnnoiseState == nullptr) {
            break;
        }

        uint32_t inputRead =
            readIndex.load(std::memory_order_relaxed);

        uint32_t inputWrite =
            writeIndex.load(std::memory_order_acquire);

        if (inputWrite - inputRead < RNNOISE_FRAME_SIZE) {
            std::this_thread::sleep_for(
                std::chrono::milliseconds(1)
            );
            continue;
        }

        uint32_t outputWrite =
            processedWriteIndex.load(std::memory_order_relaxed);

        uint32_t outputRead =
            processedReadIndex.load(std::memory_order_acquire);

        if (BUFFER_SIZE - (outputWrite - outputRead)
            < RNNOISE_FRAME_SIZE) {
            std::this_thread::sleep_for(
                std::chrono::milliseconds(1)
            );
            continue;
        }

        for (int i = 0; i < RNNOISE_FRAME_SIZE; i++) {
            float sample =
                audioBuffer[(inputRead + i) & BUFFER_MASK];

            dryAudioBuffer[
                (outputWrite + i) & BUFFER_MASK
            ] = sample;

            rnnoiseInputFrame[i] = sample * 32768.0f;
        }

        rnnoise_process_frame(
            rnnoiseState,
            rnnoiseOutputFrame,
            rnnoiseInputFrame
        );

        for (int i = 0; i < RNNOISE_FRAME_SIZE; i++) {
            processedAudioBuffer[
                (outputWrite + i) & BUFFER_MASK
            ] = rnnoiseOutputFrame[i] / 32768.0f;
        }

        readIndex.store(
            inputRead + RNNOISE_FRAME_SIZE,
            std::memory_order_release
        );

        processedWriteIndex.store(
            outputWrite + RNNOISE_FRAME_SIZE,
            std::memory_order_release
        );
    }
}

class AudioCallback : public oboe::AudioStreamDataCallback {
public:
    explicit AudioCallback(bool input) : isInput(input) {}

    oboe::DataCallbackResult onAudioReady(
        oboe::AudioStream*,
        void* audioData,
        int32_t numFrames
    ) override {

        float* samples = static_cast<float*>(audioData);

        if (isInput) {
            uint32_t write = writeIndex.load(
                std::memory_order_relaxed
            );

            uint32_t read = readIndex.load(
                std::memory_order_acquire
            );

            uint32_t available = BUFFER_SIZE - (write - read);

            uint32_t framesToWrite = std::min(
                static_cast<uint32_t>(numFrames),
                available
            );

            inputDroppedFrames.fetch_add(
    static_cast<uint64_t>(numFrames) - framesToWrite,
    std::memory_order_relaxed
);

            for (uint32_t i = 0; i < framesToWrite; ++i) {
                audioBuffer[(write + i) & BUFFER_MASK] = samples[i];
            }

            writeIndex.store(
                write + framesToWrite,
                std::memory_order_release
            );
            uint32_t occupancy =
    write + framesToWrite - read;

uint32_t previous =
    maxBufferOccupancy.load(std::memory_order_relaxed);
uint32_t previousMin = minBufferOccupancy.load(std::memory_order_relaxed);

while (occupancy < previousMin &&
       !minBufferOccupancy.compare_exchange_weak(
           previousMin, occupancy, std::memory_order_relaxed
       )) {}
while (occupancy > previous &&
       !maxBufferOccupancy.compare_exchange_weak(
           previous,
           occupancy,
           std::memory_order_relaxed
       )) {
}

        } else {
    applyPendingEqChanges();

    bool noiseReduction =
        noiseReductionEnabled.load(std::memory_order_relaxed);

    uint32_t read = processedReadIndex.load(
        std::memory_order_relaxed
    );

    uint32_t write = processedWriteIndex.load(
        std::memory_order_acquire
    );

    uint32_t available = write - read;

    uint32_t framesToRead = std::min(
        static_cast<uint32_t>(numFrames),
        available
    );

    uint64_t missingFrames =
        static_cast<uint64_t>(numFrames) - framesToRead;

    for (uint32_t i = 0; i < framesToRead; i++) {
        uint32_t index = (read + i) & BUFFER_MASK;

        float inputSample = noiseReduction
            ? processedAudioBuffer[index]
            : dryAudioBuffer[index];

        float leftSample = inputSample;
        float rightSample = inputSample;

        for (int band = 0; band < EQ_BAND_COUNT; band++) {
            leftSample = leftEqFilters[band].process(leftSample);
            rightSample = rightEqFilters[band].process(rightSample);
        }

        samples[i * 2] = leftLimiter.process(leftSample);
        samples[i * 2 + 1] = rightLimiter.process(rightSample);
    }

    for (uint32_t i = framesToRead;
         i < static_cast<uint32_t>(numFrames);
         i++) {
        samples[i * 2] = 0.0f;
        samples[i * 2 + 1] = 0.0f;
    }

    processedReadIndex.store(
        read + framesToRead,
        std::memory_order_release
    );

    outputUnderrunFrames.fetch_add(
        missingFrames,
        std::memory_order_relaxed
    );

    uint64_t currentFrame = outputFramesProcessed.fetch_add(
        static_cast<uint64_t>(numFrames),
        std::memory_order_relaxed
    );

    if (currentFrame < STARTUP_FRAMES) {
        startupUnderrunFrames.fetch_add(
            missingFrames,
            std::memory_order_relaxed
        );
    } else {
        steadyUnderrunFrames.fetch_add(
            missingFrames,
            std::memory_order_relaxed
        );
    }
}
        return oboe::DataCallbackResult::Continue;
    }

private:
    bool isInput;
};

static AudioCallback inputCallback(true);
static AudioCallback outputCallback(false);

static void closeStreams() {
    rnnoiseThreadRunning.store(
        false,
        std::memory_order_release
    );

    if (rnnoiseThread.joinable()) {
        rnnoiseThread.join();
    }

    if (inputStream) {
        inputStream->requestStop();
        inputStream->close();
        inputStream.reset();
    }

    if (outputStream) {
        outputStream->requestStop();
        outputStream->close();
        outputStream.reset();
    }

    writeIndex.store(0);
    readIndex.store(0);

    processedWriteIndex.store(0);
    processedReadIndex.store(0);

    if (rnnoiseState) {
        rnnoise_destroy(rnnoiseState);
        rnnoiseState = nullptr;
    }
}

static std::atomic<bool> audioStreamError{false};

class AudioErrorCallback : public oboe::AudioStreamErrorCallback {
public:
    void onErrorBeforeClose(
        oboe::AudioStream* stream,
        oboe::Result error
    ) override {
        LOG_INFO(
            "AUDIO ERROR BEFORE CLOSE | Result=%d",
            static_cast<int>(error)
        );
    }

    void onErrorAfterClose(
        oboe::AudioStream* stream,
        oboe::Result error
    ) override {
        audioStreamError.store(true, std::memory_order_relaxed);

        LOG_INFO(
            "AUDIO ERROR AFTER CLOSE | Result=%d",
            static_cast<int>(error)
        );
    }
};

static std::shared_ptr<AudioErrorCallback> audioErrorCallback =
    std::make_shared<AudioErrorCallback>();

extern "C"
JNIEXPORT jboolean JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeStart(
    JNIEnv*,
    jobject
) {
    std::lock_guard<std::mutex> lock(engineMutex);

    if (inputStream && outputStream) {
        return JNI_TRUE;
    }

    closeStreams();

// Reset ring buffer for a fresh audio session.
readIndex.store(0, std::memory_order_relaxed);
writeIndex.store(0, std::memory_order_relaxed);

configureEqualizer();
rnnoiseState = rnnoise_create(nullptr);

if (!rnnoiseState) {
    LOG_INFO("RNNOISE INITIALIZATION FAILED");
    return JNI_FALSE;
}

LOG_INFO("RNNOISE INITIALIZED SUCCESSFULLY");
    inputDroppedFrames.store(0);
outputUnderrunFrames.store(0);
maxBufferOccupancy.store(0);
minBufferOccupancy.store(BUFFER_SIZE);
outputFramesProcessed.store(0);
startupUnderrunFrames.store(0);
steadyUnderrunFrames.store(0);
    leftLimiter.reset();
    rightLimiter.reset();

    oboe::AudioStreamBuilder outputBuilder;
    outputBuilder.setDirection(oboe::Direction::Output);
    outputBuilder.setPerformanceMode(oboe::PerformanceMode::LowLatency);
    outputBuilder.setSharingMode(oboe::SharingMode::Shared);
    outputBuilder.setFormat(oboe::AudioFormat::Float);
    outputBuilder.setChannelCount(oboe::ChannelCount::Stereo);
    outputBuilder.setSampleRate(SAMPLE_RATE);
    outputBuilder.setUsage(oboe::Usage::Media);
    outputBuilder.setContentType(oboe::ContentType::Speech);
    outputBuilder.setDataCallback(&outputCallback);
    outputBuilder.setErrorCallback(audioErrorCallback);
    oboe::Result result = outputBuilder.openStream(outputStream);

    if (result != oboe::Result::OK) {
        closeStreams();
        return JNI_FALSE;
    }

    oboe::AudioStreamBuilder inputBuilder;
    inputBuilder.setDirection(oboe::Direction::Input);
    inputBuilder.setPerformanceMode(oboe::PerformanceMode::LowLatency);
    inputBuilder.setSharingMode(oboe::SharingMode::Shared);
    inputBuilder.setFormat(oboe::AudioFormat::Float);
    inputBuilder.setChannelCount(oboe::ChannelCount::Mono);
    inputBuilder.setSampleRate(SAMPLE_RATE);
    inputBuilder.setDataCallback(&inputCallback);
    inputBuilder.setErrorCallback(audioErrorCallback);
    result = inputBuilder.openStream(inputStream);

    if (result != oboe::Result::OK) {
        closeStreams();
        return JNI_FALSE;
    }

    if (inputStream->getSampleRate() != SAMPLE_RATE ||
        outputStream->getSampleRate() != SAMPLE_RATE ||
        inputStream->getChannelCount() != 1 ||
        outputStream->getChannelCount() != 2 ||
        inputStream->getFormat() != oboe::AudioFormat::Float ||
        outputStream->getFormat() != oboe::AudioFormat::Float) {
        closeStreams();
        return JNI_FALSE;
    }

    result = inputStream->requestStart();

if (result != oboe::Result::OK) {
    closeStreams();
    return JNI_FALSE;
}
processedReadIndex.store(0, std::memory_order_relaxed);
processedWriteIndex.store(0, std::memory_order_relaxed);

rnnoiseThreadRunning.store(
    true,
    std::memory_order_release
);

try {
    rnnoiseThread = std::thread(runRnnoiseProcessing);
} catch (...) {
    rnnoiseThreadRunning.store(false, std::memory_order_release);
    closeStreams();
    return JNI_FALSE;
}
// Wait for input audio to populate the ring buffer.
bool bufferReady = false;

for (int i = 0; i < 100; ++i) {
    uint32_t write = processedWriteIndex.load(
    std::memory_order_acquire
);

uint32_t read = processedReadIndex.load(
    std::memory_order_acquire
);

if (write - read >= 960) {
        bufferReady = true;
        break;
    }

    std::this_thread::sleep_for(std::chrono::milliseconds(1));
}

if (!bufferReady) {
    closeStreams();
    return JNI_FALSE;
}

result = outputStream->requestStart();

if (result != oboe::Result::OK) {
    closeStreams();
    return JNI_FALSE;
}

logStreamInfo("INPUT", inputStream);
logStreamInfo("OUTPUT", outputStream);

return JNI_TRUE;
}

extern "C"
JNIEXPORT void JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeStop(
    JNIEnv*,
    jobject
) {
    std::lock_guard<std::mutex> lock(engineMutex);

LOG_INFO(
    "BUFFER STATS | InputDropped=%llu | OutputUnderrun=%llu | MaxOccupancy=%u",
    static_cast<unsigned long long>(inputDroppedFrames.load()),
    static_cast<unsigned long long>(outputUnderrunFrames.load()),
    maxBufferOccupancy.load()
);

LOG_INFO(
    "UNDERRUN SPLIT | First3Seconds=%llu | After3Seconds=%llu",
    static_cast<unsigned long long>(startupUnderrunFrames.load()),
    static_cast<unsigned long long>(steadyUnderrunFrames.load())
);
LOG_INFO(
    "BUFFER RANGE | MinOccupancy=%u | MaxOccupancy=%u",
    minBufferOccupancy.load(),
    maxBufferOccupancy.load()
);
__android_log_print(
    ANDROID_LOG_INFO,
    "HearingAssistAudio",
    "PREFILL TIMEOUT | InputWrite=%u | InputRead=%u | ProcessedWrite=%u | ProcessedRead=%u",
    writeIndex.load(),
    readIndex.load(),
    processedWriteIndex.load(),
    processedReadIndex.load()
);
closeStreams();
audioStreamError.store(false, std::memory_order_relaxed);
}

extern "C"
JNIEXPORT jboolean JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeHasError(
    JNIEnv*,
    jobject
) {
    return audioStreamError.load(std::memory_order_acquire)
        ? JNI_TRUE
        : JNI_FALSE;
}


extern "C"
JNIEXPORT jboolean JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeSetEqGains(
    JNIEnv* env,
    jobject,
    jfloatArray gains
) {
    jfloat values[EQ_BAND_COUNT];

    if (!validateGains(env, gains, values)) {
        return JNI_FALSE;
    }

    publishGains(values, values);

    return JNI_TRUE;
}

extern "C"
JNIEXPORT jboolean JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeSetStereoEqGains(
    JNIEnv* env,
    jobject,
    jfloatArray leftGains,
    jfloatArray rightGains
) {
    jfloat leftValues[EQ_BAND_COUNT];
    jfloat rightValues[EQ_BAND_COUNT];

    if (!validateGains(env, leftGains, leftValues) ||
        !validateGains(env, rightGains, rightValues)) {
        return JNI_FALSE;
    }

    publishGains(leftValues, rightValues);

    return JNI_TRUE;
}


extern "C"
JNIEXPORT void JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeSetNoiseReductionEnabled(
    JNIEnv* env,
    jobject,
    jboolean enabled
) {
    noiseReductionEnabled.store(
        enabled == JNI_TRUE,
        std::memory_order_relaxed
    );

    __android_log_print(
        ANDROID_LOG_INFO,
        "HearingAssistAudio",
        "Noise Reduction: %s",
        enabled == JNI_TRUE ? "ON" : "OFF"
    );
}