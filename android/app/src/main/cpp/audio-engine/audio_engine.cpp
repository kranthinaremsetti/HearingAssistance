
#include <jni.h>
#include <oboe/Oboe.h>
#include <cmath>
#include <atomic>
#include <memory>
#include <mutex>
#include <cstdint>
#include <algorithm>

constexpr int32_t SAMPLE_RATE = 48000;
constexpr uint32_t BUFFER_SIZE = 4096;
constexpr uint32_t BUFFER_MASK = BUFFER_SIZE - 1;

static_assert((BUFFER_SIZE & BUFFER_MASK) == 0,
              "Buffer size must be a power of two");

static float audioBuffer[BUFFER_SIZE]{};

static std::atomic<uint32_t> writeIndex{0};
static std::atomic<uint32_t> readIndex{0};

static std::mutex engineMutex;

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

static AudioLimiter audioLimiter;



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

static const float EQ_GAINS[EQ_BAND_COUNT] = {
    0.0f,
    0.0f,
    3.0f,
    0.0f,
    0.0f,
    0.0f,
    0.0f
};

static std::atomic<float> requestedGains[EQ_BAND_COUNT] = {
    0.0f, 0.0f, 3.0f, 0.0f, 0.0f, 0.0f, 0.0f
};

static std::atomic<uint32_t> requestedGainVersion{0};
static uint32_t appliedGainVersion = 0;

static std::mutex gainUpdateMutex;

static BiquadFilter eqFilters[EQ_BAND_COUNT];

static void configureEqualizer() {
    for (int i = 0; i < EQ_BAND_COUNT; i++) {
        eqFilters[i].configure(
            EQ_FREQUENCIES[i],
            requestedGains[i].load(std::memory_order_relaxed),
            1.0f,
            SAMPLE_RATE
        );

        eqFilters[i].reset();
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

    float gains[EQ_BAND_COUNT];

    for (int i = 0; i < EQ_BAND_COUNT; i++) {
        gains[i] = requestedGains[i].load(
            std::memory_order_relaxed
        );
    }

    uint32_t confirmedVersion =
        requestedGainVersion.load(std::memory_order_acquire);

    if (version != confirmedVersion) {
        return;
    }

    for (int i = 0; i < EQ_BAND_COUNT; i++) {
        eqFilters[i].configure(
            EQ_FREQUENCIES[i],
            gains[i],
            1.0f,
            SAMPLE_RATE
        );
    }

    appliedGainVersion = version;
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

            for (uint32_t i = 0; i < framesToWrite; ++i) {
                audioBuffer[(write + i) & BUFFER_MASK] = samples[i];
            }

            writeIndex.store(
                write + framesToWrite,
                std::memory_order_release
            );
        } else {
            applyPendingEqChanges();

            uint32_t read = readIndex.load(
                std::memory_order_relaxed
            );

            uint32_t write = writeIndex.load(
                std::memory_order_acquire
            );

            uint32_t available = write - read;

            uint32_t framesToRead = std::min(
                static_cast<uint32_t>(numFrames),
                available
            );

            for (uint32_t i = 0; i < framesToRead; ++i) {
                float sample = audioBuffer[(read + i) & BUFFER_MASK];

                for (int band = 0; band < EQ_BAND_COUNT; band++) {
                    sample = eqFilters[band].process(sample);
                }

                samples[i] = audioLimiter.process(sample);
            }

            for (
                uint32_t i = framesToRead;
                i < static_cast<uint32_t>(numFrames);
                ++i
            ) {
                samples[i] = 0.0f;
            }

            readIndex.store(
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

    writeIndex.store(0);
    readIndex.store(0);
}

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

    configureEqualizer();
audioLimiter.reset();

    oboe::AudioStreamBuilder outputBuilder;
    outputBuilder.setDirection(oboe::Direction::Output);
    outputBuilder.setPerformanceMode(oboe::PerformanceMode::LowLatency);
    outputBuilder.setSharingMode(oboe::SharingMode::Shared);
    outputBuilder.setFormat(oboe::AudioFormat::Float);
    outputBuilder.setChannelCount(oboe::ChannelCount::Mono);
    outputBuilder.setSampleRate(SAMPLE_RATE);
    outputBuilder.setUsage(oboe::Usage::Media);
    outputBuilder.setContentType(oboe::ContentType::Speech);
    outputBuilder.setDataCallback(&outputCallback);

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

    result = inputBuilder.openStream(inputStream);

    if (result != oboe::Result::OK) {
        closeStreams();
        return JNI_FALSE;
    }

    if (inputStream->getSampleRate() != outputStream->getSampleRate() ||
        inputStream->getChannelCount() != 1 ||
        outputStream->getChannelCount() != 1 ||
        inputStream->getFormat() != oboe::AudioFormat::Float ||
        outputStream->getFormat() != oboe::AudioFormat::Float) {
        closeStreams();
        return JNI_FALSE;
    }

    result = outputStream->requestStart();

    if (result != oboe::Result::OK) {
        closeStreams();
        return JNI_FALSE;
    }

    result = inputStream->requestStart();

    if (result != oboe::Result::OK) {
        closeStreams();
        return JNI_FALSE;
    }

    return JNI_TRUE;
}

extern "C"
JNIEXPORT void JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeStop(
    JNIEnv*,
    jobject
) {
    std::lock_guard<std::mutex> lock(engineMutex);
    closeStreams();
}

extern "C"
JNIEXPORT jboolean JNICALL
Java_com_kranthinaremsetti_HearingAssist_HearingAudioModule_nativeSetEqGains(
    JNIEnv* env,
    jobject,
    jfloatArray gains
) {
    if (gains == nullptr) {
        return JNI_FALSE;
    }

    if (env->GetArrayLength(gains) != EQ_BAND_COUNT) {
        return JNI_FALSE;
    }

    jfloat values[EQ_BAND_COUNT];

    env->GetFloatArrayRegion(
        gains,
        0,
        EQ_BAND_COUNT,
        values
    );

    if (env->ExceptionCheck()) {
        env->ExceptionClear();
        return JNI_FALSE;
    }

    for (int i = 0; i < EQ_BAND_COUNT; i++) {
        if (!std::isfinite(values[i]) ||
            values[i] < -6.0f ||
            values[i] > 6.0f) {
            return JNI_FALSE;
        }
    }

    {
        std::lock_guard<std::mutex> lock(gainUpdateMutex);

        requestedGainVersion.fetch_add(
            1,
            std::memory_order_acq_rel
        );

        for (int i = 0; i < EQ_BAND_COUNT; i++) {
            requestedGains[i].store(
                values[i],
                std::memory_order_relaxed
            );
        }

        requestedGainVersion.fetch_add(
            1,
            std::memory_order_release
        );
    }

    return JNI_TRUE;
}