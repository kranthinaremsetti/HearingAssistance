
package com.kranthinaremsetti.HearingAssist

import android.content.pm.PackageManager
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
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
    }

    override fun getName() = "HearingAudio"

    private external fun nativeStart(): Boolean
    private external fun nativeStop()

    @ReactMethod
    fun start(promise: Promise) {
        if (context.checkSelfPermission(
                android.Manifest.permission.RECORD_AUDIO
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            promise.reject("NO_PERMISSION", "Microphone permission is required.")
            return
        }

        try {
            if (nativeStart()) {
                promise.resolve("Audio engine started")
            } else {
                promise.reject("AUDIO_START_FAILED", "Could not open audio streams.")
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
}
