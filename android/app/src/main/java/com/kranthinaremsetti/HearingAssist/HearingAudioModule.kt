
package com.kranthinaremsetti.HearingAssist

import android.content.pm.PackageManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableType
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class HearingAudioModule(
    private val context: ReactApplicationContext
) : ReactContextBaseJavaModule(context) {

    companion object {
        init {
            System.loadLibrary("hearingassist-audio")
        }

        private const val EQ_BAND_COUNT = 9
        private const val MIN_GAIN = -12.0f
        private const val MAX_GAIN = 12.0f
    }

    override fun getName() = "HearingAudio"

    private external fun nativeStart(): Boolean
    private external fun nativeStop()
    private external fun nativeSetEqGains(gains: FloatArray): Boolean
    private external fun nativeHasError(): Boolean
    private external fun nativeSetWDRCEnabled(enabled: Boolean)
    private external fun nativeSetNoiseReductionEnabled(enabled: Boolean)
    private external fun nativeSetStereoEqGains(
        leftGains: FloatArray,
        rightGains: FloatArray
    ): Boolean
    
    private external fun nativeSetWDRCParameters(
        kneePoint: Float,
        ratio: Float,
        maxGain: Float,
        attack: Float,
        release: Float
    ): Boolean
    @ReactMethod
fun hasAudioError(promise: Promise) {
    try {
        promise.resolve(nativeHasError())
    } catch (e: Exception) {
        promise.reject("AUDIO_STATUS_ERROR", e.message, e)
    }
}

    @ReactMethod
fun setWDRCParameters(
    kneePoint: Double,
    ratio: Double,
    maxGain: Double,
    attack: Double,
    release: Double,
    promise: Promise
) {
    try {
        val valid =
            kneePoint in -50.0..-20.0 &&
            ratio in 1.0..4.0 &&
            maxGain in 0.0..12.0 &&
            attack in 5.0..50.0 &&
            release in 50.0..300.0

        if (!valid) {
            promise.reject("INVALID_PARAMETERS", "WDRC parameters are outside allowed ranges.")
            return
        }

        val success = nativeSetWDRCParameters(
            kneePoint.toFloat(),
            ratio.toFloat(),
            maxGain.toFloat(),
            attack.toFloat(),
            release.toFloat()
        )

        if (success) {
            promise.resolve("WDRC parameters updated")
        } else {
            promise.reject("NATIVE_ERROR", "Could not update WDRC parameters.")
        }
    } catch (e: Exception) {
        promise.reject("WDRC_ERROR", e.message, e)
    }
}

    @ReactMethod
fun setNoiseReductionEnabled(enabled: Boolean, promise: Promise) {
    try {
        nativeSetNoiseReductionEnabled(enabled)
        promise.resolve("Noise reduction ${if (enabled) "enabled" else "disabled"}")
    } catch (e: Exception) {
        promise.reject("NOISE_REDUCTION_ERROR", e.message, e)
    }
}

    @ReactMethod
fun setWDRCEnabled(enabled: Boolean, promise: Promise) {
    try {
        nativeSetWDRCEnabled(enabled)
        promise.resolve(
            "WDRC ${if (enabled) "enabled" else "disabled"}"
        )
    } catch (e: Exception) {
        promise.reject("WDRC_ERROR", e.message, e)
    }
}

    @ReactMethod
    fun start(promise: Promise) {
        if (context.checkSelfPermission(
                android.Manifest.permission.RECORD_AUDIO
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            promise.reject(
                "NO_PERMISSION",
                "Microphone permission is required."
            )
            return
        }

        try {
            if (nativeStart()) {
                promise.resolve("Audio engine started")
            } else {
                promise.reject(
                    "AUDIO_START_FAILED",
                    "Could not open audio streams. Check audio device compatibility."
                )
            }
        } catch (e: Exception) {
            promise.reject("AUDIO_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun stop(promise: Promise) {
        try {
            nativeStop()
            promise.resolve("Audio engine stopped")
        } catch (e: Exception) {
            promise.reject("AUDIO_STOP_FAILED", e.message, e)
        }
    }

    private fun validateGains(
        gains: ReadableArray
    ): FloatArray? {
        if (gains.size() != EQ_BAND_COUNT) {
            return null
        }

        val values = FloatArray(EQ_BAND_COUNT)

        for (i in 0 until EQ_BAND_COUNT) {
            if (gains.getType(i) != ReadableType.Number) {
                return null
            }

            val value = gains.getDouble(i).toFloat()

            if (!value.isFinite() ||
                value < MIN_GAIN ||
                value > MAX_GAIN
            ) {
                return null
            }

            values[i] = value
        }

        return values
    }

    @ReactMethod
    fun setEqGains(gains: ReadableArray, promise: Promise) {
        try {
            val values = validateGains(gains)

            if (values == null) {
                promise.reject(
                    "INVALID_EQ_VALUES",
                    "Exactly 9 numeric EQ values between -12 and +12 dB are required."
                )
                return
            }

            if (nativeSetEqGains(values)) {
                promise.resolve("EQ settings updated for both ears")
            } else {
                promise.reject(
                    "EQ_UPDATE_FAILED",
                    "Could not update EQ settings."
                )
            }
        } catch (e: Exception) {
            promise.reject("EQ_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun setStereoEqGains(
        leftGains: ReadableArray,
        rightGains: ReadableArray,
        promise: Promise
    ) {
        try {
            val leftValues = validateGains(leftGains)
            val rightValues = validateGains(rightGains)

            if (leftValues == null || rightValues == null) {
                promise.reject(
                    "INVALID_STEREO_EQ_VALUES",
                    "Both ears require exactly 9 numeric EQ values between -12 and +12 dB."
                )
                return
            }

            if (nativeSetStereoEqGains(leftValues, rightValues)) {
                promise.resolve("Independent left and right EQ settings updated")
            } else {
                promise.reject(
                    "STEREO_EQ_UPDATE_FAILED",
                    "Could not update independent EQ settings."
                )
            }
        } catch (e: Exception) {
            promise.reject("STEREO_EQ_ERROR", e.message, e)
        }
    }
}
