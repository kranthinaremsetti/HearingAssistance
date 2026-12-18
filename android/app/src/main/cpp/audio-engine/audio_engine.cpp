
#include <jni.h>
#include <oboe/Oboe.h>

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
                samples[i] = audioBuffer[(read + i) & BUFFER_MASK];
            }

            for (uint32_t i = framesToRead;
                 i < static_cast<uint32_t>(numFrames); ++i) {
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
