
package com.kranthinaremsetti.HearingAssist

import android.content.pm.PackageManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableType
class HearingAudioModule(
    private val context: ReactApplicationContext
) : ReactContextBaseJavaModule(context) {

    companion object {
        init {
            System.loadLibrary("hearingassist-audio")
        }

        private const val EQ_BAND_COUNT = 7
        private const val MIN_GAIN = -6.0f
        private const val MAX_GAIN = 6.0f
    }

    override fun getName() = "HearingAudio"

    private external fun nativeStart(): Boolean
    private external fun nativeStop()
    private external fun nativeSetEqGains(gains: FloatArray): Boolean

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
                    "Could not open audio streams."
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

    @ReactMethod
    fun setEqGains(gains: ReadableArray, promise: Promise) {
        try {
            if (gains.size() != EQ_BAND_COUNT) {
                promise.reject(
                    "INVALID_EQ_BANDS",
                    "Exactly 7 EQ values are required."
                )
                return
            }

            val values = FloatArray(EQ_BAND_COUNT)

            for (i in 0 until EQ_BAND_COUNT) {
                if (gains.getType(i) != ReadableType.Number) { 
                    promise.reject(
                        "INVALID_EQ_VALUE",
                        "EQ values must be numbers."
                    )
                    return
                }

                val value = gains.getDouble(i).toFloat()

                if (!value.isFinite() ||
                    value < MIN_GAIN ||
                    value > MAX_GAIN
                ) {
                    promise.reject(
                        "INVALID_EQ_RANGE",
                        "EQ gain must be between -6 and +6 dB."
                    )
                    return
                }

                values[i] = value
            }

            if (nativeSetEqGains(values)) {
                promise.resolve("EQ settings updated")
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
}
