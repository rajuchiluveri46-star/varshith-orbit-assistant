package com.varshith.aiassistant

import android.Manifest
import android.content.ContentValues
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.File
import java.io.IOException
import java.io.OutputStream
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

@CapacitorPlugin(
    name = "MediaStoreSaver",
    permissions = [Permission(alias = "legacyStorage", strings = [Manifest.permission.WRITE_EXTERNAL_STORAGE])],
)
class MediaStoreSaverPlugin : Plugin() {
    private data class Destination(
        val relativePath: String,
        val legacyDirectory: String,
        val extension: String,
        val collection: Uri,
    )

    private data class Transfer(
        val uri: Uri,
        val output: OutputStream,
        val relativePath: String,
    )

    private val transfers = ConcurrentHashMap<String, Transfer>()

    @PluginMethod
    fun startSave(call: PluginCall) {
        val mimeType = call.getString("mimeType")?.trim()?.lowercase(Locale.ROOT)
        if (mimeType == null) {
            call.reject("A media type is required.")
            return
        }
        val destination = destinationFor(mimeType)
        if (destination == null) {
            call.reject("Only JPG, PNG, WEBP, and MP4 media can be saved to Gallery.")
            return
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("legacyStorage") != PermissionState.GRANTED) {
            requestPermissionForAlias("legacyStorage", call, "continueStartSave")
            return
        }
        createTransfer(call, mimeType, destination)
    }

    @PermissionCallback
    fun continueStartSave(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q && getPermissionState("legacyStorage") != PermissionState.GRANTED) {
            call.reject("Storage permission is required to save media on Android 9 and earlier.")
            return
        }
        val mimeType = call.getString("mimeType")?.trim()?.lowercase(Locale.ROOT)
        val destination = mimeType?.let(::destinationFor)
        if (mimeType == null || destination == null) {
            call.reject("The selected media format cannot be saved.")
            return
        }
        createTransfer(call, mimeType, destination)
    }

    @PluginMethod
    fun writeChunk(call: PluginCall) {
        val transferId = call.getString("transferId")
        val encoded = call.getString("data")
        if (transferId.isNullOrBlank() || encoded.isNullOrEmpty()) {
            call.reject("A transfer ID and non-empty media chunk are required.")
            return
        }
        val transfer = transfers[transferId]
        if (transfer == null) {
            call.reject("The Gallery save is no longer active.")
            return
        }
        val bytes = try {
            Base64.decode(encoded, Base64.NO_WRAP)
        } catch (_: IllegalArgumentException) {
            call.reject("The media chunk was not valid base64 data.")
            return
        }
        if (bytes.isEmpty() || bytes.size > MAX_CHUNK_BYTES) {
            call.reject("The media chunk is empty or larger than the allowed chunk size.")
            return
        }
        try {
            synchronized(transfer) { transfer.output.write(bytes) }
            call.resolve()
        } catch (_: Exception) {
            discardTransfer(transferId)
            call.reject("Could not write this media chunk. The incomplete Gallery file was removed.")
        }
    }

    @PluginMethod
    fun finishSave(call: PluginCall) {
        val transferId = call.getString("transferId")
        if (transferId.isNullOrBlank()) {
            call.reject("A transfer ID is required.")
            return
        }
        val transfer = transfers.remove(transferId)
        if (transfer == null) {
            call.reject("The Gallery save is no longer active.")
            return
        }
        try {
            synchronized(transfer) {
                transfer.output.flush()
                transfer.output.close()
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val published = ContentValues().apply {
                    put(MediaStore.MediaColumns.IS_PENDING, 0)
                }
                if (context.contentResolver.update(transfer.uri, published, null, null) == 0) {
                    throw IOException("MediaStore did not publish the saved file.")
                }
            }
            call.resolve(JSObject().apply {
                put("uri", transfer.uri.toString())
                put("relativePath", transfer.relativePath)
            })
        } catch (_: Exception) {
            deleteMedia(transfer.uri)
            call.reject("Could not finish saving this media file. The incomplete Gallery file was removed.")
        }
    }

    @PluginMethod
    fun cancelSave(call: PluginCall) {
        val transferId = call.getString("transferId")
        if (!transferId.isNullOrBlank()) discardTransfer(transferId)
        call.resolve()
    }

    override fun handleOnDestroy() {
        transfers.keys.toList().forEach(::discardTransfer)
        super.handleOnDestroy()
    }

    private fun createTransfer(call: PluginCall, mimeType: String, destination: Destination) {
        val requestedName = call.getString("filename")
        if (requestedName.isNullOrBlank()) {
            call.reject("A filename is required.")
            return
        }
        var uri: Uri? = null
        var output: OutputStream? = null
        try {
            val filename = safeFilename(requestedName, destination.extension)
            val values = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, filename)
                put(MediaStore.MediaColumns.MIME_TYPE, mimeType)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, destination.relativePath)
                values.put(MediaStore.MediaColumns.IS_PENDING, 1)
            } else {
                val directory = File(
                    Environment.getExternalStoragePublicDirectory(destination.legacyDirectory),
                    "VARSHITH AI",
                )
                if ((!directory.exists() && !directory.mkdirs()) || !directory.isDirectory) {
                    throw IOException("Could not create the Gallery directory.")
                }
                values.put(MediaStore.MediaColumns.DATA, File(directory, filename).absolutePath)
            }

            val createdUri = context.contentResolver.insert(destination.collection, values)
                ?: throw IOException("MediaStore could not create the output file.")
            uri = createdUri
            output = context.contentResolver.openOutputStream(createdUri, "w")
                ?: throw IOException("MediaStore could not open the output file.")

            val transferId = UUID.randomUUID().toString()
            transfers[transferId] = Transfer(createdUri, output, destination.relativePath)
            val result = JSObject().apply {
                put("transferId", transferId)
                put("chunkSize", MAX_CHUNK_BYTES)
            }
            call.resolve(result)
        } catch (_: Exception) {
            try { output?.close() } catch (_: Exception) { /* best-effort cleanup */ }
            uri?.let(::deleteMedia)
            call.reject("Could not prepare a Gallery file. Check available device storage and try again.")
        }
    }

    private fun discardTransfer(transferId: String) {
        val transfer = transfers.remove(transferId) ?: return
        try { synchronized(transfer) { transfer.output.close() } } catch (_: Exception) { /* best-effort cleanup */ }
        deleteMedia(transfer.uri)
    }

    private fun deleteMedia(uri: Uri) {
        try { context.contentResolver.delete(uri, null, null) } catch (_: Exception) { /* best-effort cleanup */ }
    }

    private fun destinationFor(mimeType: String): Destination? = when (mimeType) {
        "image/jpeg" -> Destination("Pictures/VARSHITH AI", Environment.DIRECTORY_PICTURES, "jpg", MediaStore.Images.Media.EXTERNAL_CONTENT_URI)
        "image/png" -> Destination("Pictures/VARSHITH AI", Environment.DIRECTORY_PICTURES, "png", MediaStore.Images.Media.EXTERNAL_CONTENT_URI)
        "image/webp" -> Destination("Pictures/VARSHITH AI", Environment.DIRECTORY_PICTURES, "webp", MediaStore.Images.Media.EXTERNAL_CONTENT_URI)
        "video/mp4" -> Destination("Movies/VARSHITH AI", Environment.DIRECTORY_MOVIES, "mp4", MediaStore.Video.Media.EXTERNAL_CONTENT_URI)
        else -> null
    }

    private fun safeFilename(filename: String, extension: String): String {
        val name = filename.substringAfterLast('/').substringAfterLast('\\')
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
            .take(120)
        val stem = name.substringBeforeLast('.', name).ifBlank { "varshith-ai-output" }
        return "${stem.take(100)}.$extension"
    }

    private companion object {
        const val MAX_CHUNK_BYTES = 256 * 1024
    }
}