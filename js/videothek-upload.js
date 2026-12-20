/* Video-Upload: Metadaten prüfen, bei Bedarf auf 1080p komprimieren, mit Fortschritt hochladen. */
(function () {
  var MAX_BYTES = 500 * 1024 * 1024;
  var LARGE_BYTES = 100 * 1024 * 1024;
  var ffmpegRef = null;

  function fail(message) {
    var err = new Error(message);
    err.isUploadError = true;
    return err;
  }

  function even(n) {
    n = Math.max(2, Math.round(n));
    return n % 2 === 0 ? n : n - 1;
  }

  function targetBox(width, height) {
    if (width >= height) return { maxW: 1920, maxH: 1080 };
    return { maxW: 1080, maxH: 1920 };
  }

  function exceeds1080(width, height) {
    var box = targetBox(width, height);
    return width > box.maxW || height > box.maxH;
  }

  function readVideoMeta(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var video = document.createElement("video");
      video.preload = "metadata";
      video.onloadedmetadata = function () {
        var meta = {
          width: video.videoWidth || 0,
          height: video.videoHeight || 0,
          duration: video.duration || 0
        };
        URL.revokeObjectURL(url);
        if (!meta.width || !meta.height) {
          reject(fail("Die Auflösung des Videos konnte nicht gelesen werden."));
          return;
        }
        resolve(meta);
      };
      video.onerror = function () {
        URL.revokeObjectURL(url);
        reject(fail("Das Video konnte nicht gelesen werden. Bitte MP4, WebM oder MOV verwenden."));
      };
      video.src = url;
    });
  }

  function needsCompression(file, meta) {
    return exceeds1080(meta.width, meta.height) || file.size > LARGE_BYTES;
  }

  async function getFFmpeg(onStatus) {
    if (ffmpegRef && ffmpegRef.loaded) return ffmpegRef;
    if (!window.FFmpegWASM || !window.FFmpegWASM.FFmpeg) {
      throw fail("Die Komprimierung konnte nicht geladen werden.");
    }
    if (onStatus) onStatus("Komprimierung wird vorbereitet …", 0.02);
    var ffmpeg = new window.FFmpegWASM.FFmpeg();
    var base = new URL("js/vendor/ffmpeg/", window.location.href).href;
    try {
      await ffmpeg.load({
        coreURL: base + "ffmpeg-core.js",
        wasmURL: base + "ffmpeg-core.wasm"
      });
    } catch (ex) {
      throw fail("Die Komprimierung konnte nicht gestartet werden: " + (ex.message || ex));
    }
    ffmpegRef = ffmpeg;
    return ffmpeg;
  }

  async function compressTo1080(file, meta, onStatus) {
    var ffmpeg = await getFFmpeg(onStatus);
    var box = targetBox(meta.width, meta.height);
    var inputName = "input." + ((file.name.split(".").pop() || "mp4").toLowerCase());
    var outputName = "output.mp4";
    var logs = [];
    var onProgress = function (ev) {
      var p = Math.max(0, Math.min(1, ev && typeof ev.progress === "number" ? ev.progress : 0));
      if (onStatus) onStatus("Video wird auf 1080p komprimiert …", 0.08 + p * 0.72);
    };
    var onLog = function (ev) {
      if (ev && ev.message) logs.push(ev.message);
    };
    ffmpeg.on("progress", onProgress);
    ffmpeg.on("log", onLog);
    try {
      if (onStatus) onStatus("Video wird auf 1080p komprimiert …", 0.08);
      var buffer = new Uint8Array(await file.arrayBuffer());
      await ffmpeg.writeFile(inputName, buffer);
      var scale = "scale=min(" + box.maxW + "\\,iw):min(" + box.maxH + "\\,ih):force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2";
      var code = await ffmpeg.exec([
        "-i", inputName,
        "-map", "0:v:0",
        "-map", "0:a:0?",
        "-vf", scale,
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "23",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "128k",
        "-movflags", "+faststart",
        outputName
      ]);
      if (code !== 0) {
        var detail = logs.filter(function (line) {
          return /error|failed|invalid|not found|unknown/i.test(line);
        }).slice(-2).join(" ");
        throw fail("Die Komprimierung ist fehlgeschlagen." + (detail ? " " + detail : ""));
      }
      var data = await ffmpeg.readFile(outputName);
      var bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      var out = new File([bytes], (file.name.replace(/\.[^.]+$/, "") || "video") + "-1080p.mp4", { type: "video/mp4" });
      if (!out.size) throw fail("Die Komprimierung hat keine gültige Datei erzeugt.");
      return out;
    } catch (ex) {
      if (ex && ex.isUploadError) throw ex;
      throw fail("Die Komprimierung ist fehlgeschlagen: " + (ex.message || ex));
    } finally {
      ffmpeg.off("progress", onProgress);
      ffmpeg.off("log", onLog);
      try { await ffmpeg.deleteFile(inputName); } catch (e) { /* ignorieren */ }
      try { await ffmpeg.deleteFile(outputName); } catch (e) { /* ignorieren */ }
    }
  }

  async function prepareVideo(file, onStatus) {
    if (!file) throw fail("Bitte eine Video-Datei auswählen.");
    if (onStatus) onStatus("Video wird geprüft …", 0.01);
    var meta = await readVideoMeta(file);
    var prepared = file;
    if (needsCompression(file, meta) || file.size > MAX_BYTES) {
      prepared = await compressTo1080(file, meta, onStatus);
    }
    if (prepared.size > MAX_BYTES) {
      throw fail("Das Video ist auch nach der Komprimierung größer als 500 MB. Bitte eine kürzere oder kleinere Datei verwenden.");
    }
    return prepared;
  }

  async function uploadWithProgress(bucket, file, onProgress) {
    if (!window.SB || typeof window.SB.get !== "function") {
      throw fail("Die Upload-Verbindung ist nicht verfügbar.");
    }
    var sb = window.SB.get();
    var session = (await sb.auth.getSession()).data.session;
    if (!session) throw fail("Die Sitzung ist abgelaufen. Bitte erneut anmelden.");
    var ext = (file.name.split(".").pop() || "bin").toLowerCase();
    var name = Date.now() + "_" + Math.random().toString(36).slice(2) + "." + ext;
    var url = window.SB.URL + "/storage/v1/object/" + bucket + "/" + encodeURIComponent(name);

    await new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      xhr.setRequestHeader("Authorization", "Bearer " + session.access_token);
      xhr.setRequestHeader("apikey", window.SB.ANON_KEY);
      xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
      xhr.setRequestHeader("x-upsert", "false");
      xhr.upload.onprogress = function (ev) {
        if (ev.lengthComputable && onProgress) onProgress(ev.loaded / ev.total);
      };
      xhr.onload = function () {
        if (xhr.status >= 200 && xhr.status < 300) {
          if (onProgress) onProgress(1);
          resolve();
          return;
        }
        var message = "Upload fehlgeschlagen.";
        try {
          var body = JSON.parse(xhr.responseText || "{}");
          message = body.message || body.error || message;
        } catch (e) { /* ignorieren */ }
        if (xhr.status === 413) message = "Die Datei ist zu groß für den Upload.";
        reject(fail(message));
      };
      xhr.onerror = function () {
        reject(fail("Upload fehlgeschlagen. Bitte die Internetverbindung prüfen und erneut versuchen."));
      };
      xhr.send(file);
    });

    if (bucket === "videothek-thumbs") {
      return sb.storage.from(bucket).getPublicUrl(name).data.publicUrl;
    }
    return name;
  }

  window.VTUpload = {
    readVideoMeta: readVideoMeta,
    needsCompression: needsCompression,
    prepareVideo: prepareVideo,
    uploadWithProgress: uploadWithProgress,
    exceeds1080: exceeds1080,
    even: even
  };
})();
