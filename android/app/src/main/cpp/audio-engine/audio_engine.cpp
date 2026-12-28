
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

static_assert(
    (BUFFER_SIZE & BUFFER_MASK) == 0,
    "Buffer size must be a power of two"
);

static float audioBuffer[BUFFER_SIZE]{};
static float processedAudioBuffer[BUFFER_SIZE];
static std::atomic<uint64_t> outputCallbackCount{0};
static std::atomic<uint32_t> processedReadIndex{0};
static std::atomic<uint32_t> processedWriteIndex{0};
static std::atomic<uint32_t> rawWorkerReadIndex{0};
static std::atomic<bool> noiseReductionEnabled{false};
static std::atomic<bool> noiseWorkerRunning{false};

static constexpr uint32_t RNNOISE_FRAME_SIZE = 480;

static_assert(
    RNNOISE_FRAME_SIZE < BUFFER_SIZE,
    "RNNoise frame must fit inside the audio buffer"
);

static DenoiseState* rnnoiseState = nullptr;

static std::thread noiseWorkerThread;

static std::atomic<uint32_t> writeIndex{0};
static std::atomic<uint32_t> readIndex{0};
static void noiseWorkerLoop() {
    float inputFrame[RNNOISE_FRAME_SIZE];
    float outputFrame[RNNOISE_FRAME_SIZE];

    while (noiseWorkerRunning.load(std::memory_order_acquire)) {
        uint32_t rawRead =
            rawWorkerReadIndex.load(std::memory_order_relaxed);

        uint32_t rawWrite =
            writeIndex.load(std::memory_order_acquire);

        uint32_t rawAvailable = rawWrite - rawRead;

        uint32_t processedRead =
            processedReadIndex.load(std::memory_order_acquire);

        uint32_t processedWrite =
            processedWriteIndex.load(std::memory_order_relaxed);

        uint32_t processedAvailable =
            BUFFER_SIZE - (processedWrite - processedRead);

        if (rawAvailable < RNNOISE_FRAME_SIZE ||
            processedAvailable < RNNOISE_FRAME_SIZE) {
            std::this_thread::sleep_for(
                std::chrono::milliseconds(1)
            );
            continue;
        }

        for (uint32_t i = 0; i < RNNOISE_FRAME_SIZE; ++i) {
            inputFrame[i] =
                audioBuffer[(rawRead + i) & BUFFER_MASK];
        }

        
if (noiseReductionEnabled.load(std::memory_order_relaxed) &&
    rnnoiseState != nullptr) {

    for (uint32_t i = 0; i < RNNOISE_FRAME_SIZE; ++i) {
        inputFrame[i] *= 32768.0f;
    }

    rnnoise_process_frame(
        rnnoiseState,
        outputFrame,
        inputFrame
    );

    for (uint32_t i = 0; i < RNNOISE_FRAME_SIZE; ++i) {
        float original = inputFrame[i] / 32768.0f;
        float denoised = outputFrame[i] / 32768.0f;

        outputFrame[i] = (0.75f * denoised) + (0.25f * original);
    }

} else {
    std::copy(
        inputFrame,
        inputFrame + RNNOISE_FRAME_SIZE,
        outputFrame
    );
}


        for (uint32_t i = 0; i < RNNOISE_FRAME_SIZE; ++i) {
            processedAudioBuffer[
                (processedWrite + i) & BUFFER_MASK
            ] = outputFrame[i];
        }

        rawWorkerReadIndex.store(
            rawRead + RNNOISE_FRAME_SIZE,
            std::memory_order_release
        );

        processedWriteIndex.store(
            processedWrite + RNNOISE_FRAME_SIZE,
            std::memory_order_release
        );
    }
}

static bool startNoiseWorker() {
    if (rnnoise_get_frame_size() != RNNOISE_FRAME_SIZE) {
        __android_log_print(
            ANDROID_LOG_ERROR,
            LOG_TAG,
            "Unexpected RNNoise frame size"
        );
        return false;
    }

    rnnoiseState = rnnoise_create(nullptr);

    if (rnnoiseState == nullptr) {
        __android_log_print(
            ANDROID_LOG_ERROR,
            LOG_TAG,
            "Failed to create RNNoise state"
        );
        return false;
    }

    noiseWorkerRunning.store(
        true,
        std::memory_order_release
    );

    noiseWorkerThread = std::thread(noiseWorkerLoop);

    __android_log_print(
        ANDROID_LOG_INFO,
        LOG_TAG,
        "RNNoise worker started"
    );

    return true;
}


static void stopNoiseWorker() {
    noiseWorkerRunning.store(
        false,
        std::memory_order_release
    );

    if (noiseWorkerThread.joinable()) {
        noiseWorkerThread.join();
    }

    if (rnnoiseState != nullptr) {
        rnnoise_destroy(rnnoiseState);
        rnnoiseState = nullptr;
    }

    __android_log_print(
        ANDROID_LOG_INFO,
        LOG_TAG,
        "RNNoise worker stopped"
    );
}

static_assert(
    SAMPLE_RATE == 48000,
    "RNNoise requires a 48 kHz sample rate"
);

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

class WDRCProcessor {
private:
    float envelope = 0.0f;
    float currentGain = 1.0f;

    float kneePointDb = -30.0f;
    float compressionRatio = 2.0f;
    float maxGainDb = 12.0f;

    float attackSeconds = 0.010f;
    float releaseSeconds = 0.100f;

    float envelopeAttack = 0.0f;
    float envelopeRelease = 0.0f;
    float gainAttack = 0.0f;
    float gainRelease = 0.0f;

    void updateCoefficients() {
        envelopeAttack =
            1.0f - std::exp(-1.0f / (attackSeconds * SAMPLE_RATE));

        envelopeRelease =
            1.0f - std::exp(-1.0f / (releaseSeconds * SAMPLE_RATE));

        gainAttack = envelopeAttack;
        gainRelease = envelopeRelease;
    }

public:
    WDRCProcessor() {
        updateCoefficients();
    }

    void configure(
        float knee,
        float ratio,
        float maximumGain,
        float attack,
        float release
    ) {
        kneePointDb = knee;
        compressionRatio = ratio;
        maxGainDb = maximumGain;
        attackSeconds = attack / 1000.0f;
        releaseSeconds = release / 1000.0f;

        updateCoefficients();
    }

    float process(float sample) {
        float magnitude = std::fabs(sample);

        float coefficient =
            magnitude > envelope
                ? envelopeAttack
                : envelopeRelease;

        envelope += coefficient * (magnitude - envelope);

        float inputDb = 20.0f * std::log10(
            std::max(envelope, 0.000001f)
        );

        float gainDb = maxGainDb;

if (inputDb > kneePointDb) {
    float excessLevel = inputDb - kneePointDb;

    float compressedLevel =
        excessLevel / compressionRatio;

    gainDb = maxGainDb -
        (excessLevel - compressedLevel);
}

gainDb = std::clamp(gainDb, 0.0f, maxGainDb);

        gainDb = std::max(0.0f, gainDb);

        float targetGain = std::pow(10.0f, gainDb / 20.0f);

        float gainCoefficient =
            targetGain < currentGain
                ? gainAttack
                : gainRelease;

        currentGain += gainCoefficient *
            (targetGain - currentGain);

        return sample * currentGain;
    }

    void reset() {
        envelope = 0.0f;
        currentGain = 1.0f;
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
    void configure(
        float frequency,
        float gainDb,
        float q,
        float sampleRate
    ) {
        if (
            frequency <= 0.0f ||
            frequency >= sampleRate / 2.0f ||
            q <= 0.0f
        ) {
            return;
        }

        float A = std::pow(10.0f, gainDb / 40.0f);

        float w0 =
            2.0f * 3.14159265359f * frequency / sampleRate;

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

static constexpr int EQ_BAND_COUNT = 9;

static const float EQ_FREQUENCIES[EQ_BAND_COUNT] = {
    250.0f,
    500.0f,
    1000.0f,
    1500.0f,
    2000.0f,
    3000.0f,
    4000.0f,
    6000.0f,
    8000.0f
};

static std::atomic<float> requestedLeftGains[EQ_BAND_COUNT] = {
    0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f
};

static std::atomic<float> requestedRightGains[EQ_BAND_COUNT] = {
    0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f, 0.0f
};
static std::atomic<uint32_t> requestedGainVersion{0};
static uint32_t appliedGainVersion = 0;

static BiquadFilter leftEqFilters[EQ_BAND_COUNT];
static BiquadFilter rightEqFilters[EQ_BAND_COUNT];

static AudioLimiter leftLimiter;
static AudioLimiter rightLimiter;

static WDRCProcessor leftWDRC;
static WDRCProcessor rightWDRC;

static std::atomic<float> wdrcKneePoint{-30.0f};
static std::atomic<float> wdrcRatio{2.0f};
static std::atomic<float> wdrcMaxGain{12.0f};
static std::atomic<float> wdrcAttack{10.0f};
static std::atomic<float> wdrcRelease{100.0f};
static std::mutex wdrcUpdateMutex;
static std::atomic<uint32_t> wdrcParameterVersion{0};
static uint32_t appliedWdrcVersion = 0;

static std::atomic<bool> wdrcEnabled{true};

static void applyPendingWdrcParameters() {
    uint32_t version =
        wdrcParameterVersion.load(std::memory_order_acquire);

    if ((version & 1u) != 0 || version == appliedWdrcVersion) {
        return;
    }

    float knee = wdrcKneePoint.load(std::memory_order_relaxed);
    float ratio = wdrcRatio.load(std::memory_order_relaxed);
    float maxGain = wdrcMaxGain.load(std::memory_order_relaxed);
    float attack = wdrcAttack.load(std::memory_order_relaxed);
    float release = wdrcRelease.load(std::memory_order_relaxed);

    if (
        version != wdrcParameterVersion.load(std::memory_order_acquire)
    ) {
        return;
    }

    leftWDRC.configure(knee, ratio, maxGain, attack, release);
    rightWDRC.configure(knee, ratio, maxGain, attack, release);

    appliedWdrcVersion = version;
}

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

static bool validateGains(
    JNIEnv* env,
    jfloatArray gains,
    jfloat* values
) {
    if (
        gains == nullptr ||
        env->GetArrayLength(gains) != EQ_BAND_COUNT
    ) {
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
        if (
            !std::isfinite(values[i]) ||
            values[i] < -12.0f ||
            values[i] > 12.0f
        ) {
            return false;
        }
    }

    return true;
}

static void publishGains(
    const jfloat* left,
    const jfloat* right
) {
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

            uint32_t read = rawWorkerReadIndex.load(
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

            uint32_t previousMin =
                minBufferOccupancy.load(std::memory_order_relaxed);

            while (
                occupancy < previousMin &&
                !minBufferOccupancy.compare_exchange_weak(
                    previousMin,
                    occupancy,
                    std::memory_order_relaxed
                )
            ) {}

            while (
                occupancy > previous &&
                !maxBufferOccupancy.compare_exchange_weak(
                    previous,
                    occupancy,
                    std::memory_order_relaxed
                )
            ) {}

        } else {
            applyPendingEqChanges();
            applyPendingWdrcParameters();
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

            for (uint32_t i = 0; i < framesToRead; ++i) {
                float inputSample =
    processedAudioBuffer[(read + i) & BUFFER_MASK];

                float leftSample = inputSample;
                float rightSample = inputSample;

                for (int band = 0; band < EQ_BAND_COUNT; band++) {
                    leftSample =
                        leftEqFilters[band].process(leftSample);

                    rightSample =
                        rightEqFilters[band].process(rightSample);
                }

                if (wdrcEnabled.load(std::memory_order_relaxed)) {
    leftSample = leftWDRC.process(leftSample);
    rightSample = rightWDRC.process(rightSample);
}

samples[i * 2] =
    leftLimiter.process(leftSample);

samples[i * 2 + 1] =
    rightLimiter.process(rightSample);
            }

            for (
                uint32_t i = framesToRead;
                i < static_cast<uint32_t>(numFrames);
                ++i
            ) {
                samples[i * 2] = 0.0f;
                samples[i * 2 + 1] = 0.0f;
            }

            processedReadIndex.store(
                read + framesToRead,
                std::memory_order_release
            );
        }

        return oboe::DataCallbackResult::Continue;
    }

private:
    bool isInput;
};

static AudioCallback inputCallback(true);
static AudioCallback outputCallback(false);

static void closeStreams() {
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

    stopNoiseWorker();

    writeIndex.store(0, std::memory_order_relaxed);
    readIndex.store(0, std::memory_order_relaxed);

    rawWorkerReadIndex.store(0, std::memory_order_relaxed);
    processedReadIndex.store(0, std::memory_order_relaxed);
    processedWriteIndex.store(0, std::memory_order_relaxed);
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
        audioStreamError.store(
            true,
            std::memory_order_relaxed
        );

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
    jobject,
    jint deviceId
) {
    std::lock_guard<std::mutex> lock(engineMutex);

    if (
    inputStream &&
    outputStream &&
    !audioStreamError.load(std::memory_order_acquire)
) {
    return JNI_TRUE;
}

closeStreams();

audioStreamError.store(false, std::memory_order_release);

    readIndex.store(0, std::memory_order_relaxed);
    writeIndex.store(0, std::memory_order_relaxed);

    rawWorkerReadIndex.store(0, std::memory_order_relaxed);
    processedReadIndex.store(0, std::memory_order_relaxed);
    processedWriteIndex.store(0, std::memory_order_relaxed);

    configureEqualizer();

    inputDroppedFrames.store(0);
    outputUnderrunFrames.store(0);
    maxBufferOccupancy.store(0);
    minBufferOccupancy.store(BUFFER_SIZE);
    outputFramesProcessed.store(0);
    startupUnderrunFrames.store(0);
    steadyUnderrunFrames.store(0);

    leftLimiter.reset();
    rightLimiter.reset();
    leftWDRC.reset();
    rightWDRC.reset();

    oboe::AudioStreamBuilder outputBuilder;

    outputBuilder.setDirection(oboe::Direction::Output);
    outputBuilder.setDeviceId(deviceId);
    outputBuilder.setPerformanceMode(
        oboe::PerformanceMode::LowLatency
    );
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
    LOG_INFO("Failed to open selected output device: %d",
             static_cast<int>(result));
    closeStreams();
    return JNI_FALSE;
}

if (outputStream->getDeviceId() != deviceId) {
    LOG_INFO(
        "OUTPUT DEVICE MISMATCH | Requested=%d | Actual=%d",
        deviceId,
        outputStream->getDeviceId()
    );

    closeStreams();
    return JNI_FALSE;
}

LOG_INFO(
    "OUTPUT DEVICE VERIFIED | DeviceId=%d",
    outputStream->getDeviceId()
);
    oboe::AudioStreamBuilder inputBuilder;

    inputBuilder.setDirection(oboe::Direction::Input);
    inputBuilder.setPerformanceMode(
        oboe::PerformanceMode::LowLatency
    );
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

    if (
        inputStream->getSampleRate() != SAMPLE_RATE ||
        outputStream->getSampleRate() != SAMPLE_RATE ||
        inputStream->getChannelCount() != 1 ||
        outputStream->getChannelCount() != 2 ||
        inputStream->getFormat() != oboe::AudioFormat::Float ||
        outputStream->getFormat() != oboe::AudioFormat::Float
    ) {
        closeStreams();
        return JNI_FALSE;
    }

    if (!startNoiseWorker()) {
        closeStreams();
        return JNI_FALSE;
    }

    result = inputStream->requestStart();

    if (result != oboe::Result::OK) {
        closeStreams();
        return JNI_FALSE;
    }

    bool bufferReady = false;

    for (int i = 0; i < 200; ++i) {
        uint32_t write =
            processedWriteIndex.load(std::memory_order_acquire);

        uint32_t read =
            processedReadIndex.load(std::memory_order_acquire);

        if (write - read >= 960) {
            bufferReady = true;
            break;
        }

        std::this_thread::sleep_for(
            std::chrono::milliseconds(1)
        );
    }

    if (!bufferReady) {
        LOG_INFO("RNNoise startup timed out: processed buffer not ready");
        closeStreams();
        return JNI_FALSE;
    }

    result = outputStream->requestStart();

if (result != oboe::Result::OK) {
    closeStreams();
    return JNI_FALSE;
}

if (audioStreamError.load(std::memory_order_acquire)) {
    LOG_INFO("Audio stream error detected during startup");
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
    LOG_INFO(
    "AUDIO DIAGNOSTICS | RawWrite=%u | RawRead=%u | ProcessedWrite=%u | ProcessedRead=%u",
    writeIndex.load(),
    rawWorkerReadIndex.load(),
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

    if (
        !validateGains(env, leftGains, leftValues) ||
        !validateGains(env, rightGains, rightValues)
    ) {
        return JNI_FALSE;
    }

    publishGains(leftValues, rightValues);

    return JNI_TRUE;
}

// Enables or disables RNNoise processing in the background worker.
extern "C"
JNIEXPORT void JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeSetNoiseReductionEnabled(
    JNIEnv*,
    jobject,
    jboolean enabled
) {
    noiseReductionEnabled.store(
        enabled == JNI_TRUE,
        std::memory_order_relaxed
    );

    LOG_INFO(
        "Noise Reduction: %s",
        enabled == JNI_TRUE ? "ENABLED" : "DISABLED"
    );
}
extern "C"
JNIEXPORT void JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeSetWDRCEnabled(
    JNIEnv*,
    jobject,
    jboolean enabled
) {
    wdrcEnabled.store(
        enabled == JNI_TRUE,
        std::memory_order_relaxed
    );

    LOG_INFO(
        "WDRC %s",
        enabled == JNI_TRUE ? "ENABLED" : "DISABLED"
    );
}

extern "C"
JNIEXPORT jboolean JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeSetWDRCParameters(
    JNIEnv*,
    jobject,
    jfloat kneePoint,
    jfloat ratio,
    jfloat maxGain,
    jfloat attack,
    jfloat release
) {
    if (!std::isfinite(kneePoint) ||
        !std::isfinite(ratio) ||
        !std::isfinite(maxGain) ||
        !std::isfinite(attack) ||
        !std::isfinite(release)) {
        return JNI_FALSE;
    }

    if (kneePoint < -50.0f || kneePoint > -20.0f ||
        ratio < 1.0f || ratio > 4.0f ||
        maxGain < 0.0f || maxGain > 12.0f ||
        attack < 5.0f || attack > 50.0f ||
        release < 50.0f || release > 300.0f) {
        return JNI_FALSE;
    }

    {
        std::lock_guard<std::mutex> lock(wdrcUpdateMutex);

        wdrcParameterVersion.fetch_add(1, std::memory_order_acq_rel);

        wdrcKneePoint.store(kneePoint, std::memory_order_relaxed);
        wdrcRatio.store(ratio, std::memory_order_relaxed);
        wdrcMaxGain.store(maxGain, std::memory_order_relaxed);
        wdrcAttack.store(attack, std::memory_order_relaxed);
        wdrcRelease.store(release, std::memory_order_relaxed);

        wdrcParameterVersion.fetch_add(1, std::memory_order_release);
    }

    LOG_INFO("WDRC parameters updated");
    return JNI_TRUE;
}
