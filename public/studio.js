/* Cloud Dynasty · Aether Director v1.0 — Studio Client */
(function () {
  "use strict";

  const PRESETS = {
    monsoon:
      "Scene 1: Baarish falls on a dark Mumbai rooftop under neon clouds. " +
      "Scene 2: Lightning flashes over the city skyline. " +
      "Scene 3: A lone hero raises a Nokia 110 glowing with starlight.",
    chai:
      "Scene 1: Morning mist over a quiet gaon station with warm chai lanterns. " +
      "Scene 2: A golden sunrise rises behind the hills. " +
      "Scene 3: A child smiles looking at a glowing phone screen.",
    express:
      "Scene 1: Headlight cuts through dark rain on an empty rail track. " +
      "Scene 2: Moonlit river ripples beside the quiet village bridge. " +
      "Scene 3: A signal tower pulses across the night sky.",
    ocean:
      "Scene 1: Waves shimmer under a silver moon and quiet stars. " +
      "Scene 2: A lone silhouette holds a phone on the shore. " +
      "Scene 3: Dawn breaks gold across the ocean horizon.",
  };

  const state = {
    view: "simulator",
    phoneMode: "sms",
    ussdSessionId: "nokia-" + Math.random().toString(36).slice(2, 8),
    activeJobId: null,
    activeJobDetail: null,
    quality: "hd",
    jobs: [],
    projects: [],
    pollTimer: null,
    busy: false,
  };

  const $ = (id) => document.getElementById(id);

  const els = {
    views: {
      simulator: $("view-simulator"),
      overview: $("view-overview"),
      director: $("view-director"),
      queue: $("view-queue"),
      library: $("view-library"),
    },
    topNewProjectBtn: $("topNewProjectBtn"),
    noticeBar: $("noticeBar"),
    noticeText: $("noticeText"),
    noticeClose: $("noticeClose"),
    lcdModeLabel: $("lcdModeLabel"),
    lcdOutput: $("lcdOutput"),
    lcdInput: $("lcdInput"),
    lcdCounter: $("lcdCounter"),
    lcdSessionTag: $("lcdSessionTag"),
    modeSmsBtn: $("modeSmsBtn"),
    modeUssdBtn: $("modeUssdBtn"),
    phoneSendBtn: $("phoneSendBtn"),
    phoneClearBtn: $("phoneClearBtn"),
    viewerTitle: $("viewerTitle"),
    viewerMeta: $("viewerMeta"),
    qHdBtn: $("qHdBtn"),
    q2gBtn: $("q2gBtn"),
    videoPlayer: $("videoPlayer"),
    bandwidthNote: $("bandwidthNote"),
    copySignedHdBtn: $("copySignedHdBtn"),
    downloadHdLink: $("downloadHdLink"),
    download2gLink: $("download2gLink"),
    downloadSrtLink: $("downloadSrtLink"),
    frameCountLabel: $("frameCountLabel"),
    framesGrid: $("framesGrid"),
    overviewMetrics: $("overviewMetrics"),
    providersBody: $("providersBody"),
    pingHealthBtn: $("pingHealthBtn"),
    healthResult: $("healthResult"),
    curlCodeBlock: $("curlCodeBlock"),
    termuxCodeBlock: $("termuxCodeBlock"),
    copyCurlBtn: $("copyCurlBtn"),
    copyTermuxBtn: $("copyTermuxBtn"),
    projSelect: $("projSelect"),
    projTitle: $("projTitle"),
    projScript: $("projScript"),
    projStyle: $("projStyle"),
    projScenes: $("projScenes"),
    projResolution: $("projResolution"),
    projAspect: $("projAspect"),
    projPreset: $("projPreset"),
    projTransition: $("projTransition"),
    projGrade: $("projGrade"),
    projWatermark: $("projWatermark"),
    projAudio: $("projAudio"),
    projSfx: $("projSfx"),
    projSubtitles: $("projSubtitles"),
    projIntroOutro: $("projIntroOutro"),
    saveAndQueueBtn: $("saveAndQueueBtn"),
    analyzeStoryBtn: $("analyzeStoryBtn"),
    charactersList: $("charactersList"),
    blueprintScenesList: $("blueprintScenesList"),
    queueMeta: $("queueMeta"),
    refreshQueueBtn: $("refreshQueueBtn"),
    queueBody: $("queueBody"),
    logsTitle: $("logsTitle"),
    jobLogsBlock: $("jobLogsBlock"),
    libraryCountMeta: $("libraryCountMeta"),
    librarySearch: $("librarySearch"),
    libraryBody: $("libraryBody"),
    refreshOutboxBtn: $("refreshOutboxBtn"),
    outboxBody: $("outboxBody"),
  };

  function showNotice(msg, isError) {
    els.noticeText.textContent = msg;
    els.noticeBar.classList.toggle("error", Boolean(isError));
    els.noticeBar.classList.remove("hidden");
  }

  function hideNotice() {
    els.noticeBar.classList.add("hidden");
  }

  function fmtBytes(bytes) {
    if (!bytes || bytes <= 0) return "-";
    if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    return Math.max(1, Math.round(bytes / 1024)) + " KB";
  }

  function setBusy(flag, msg) {
    state.busy = flag;
    els.phoneSendBtn.disabled = flag;
    els.saveAndQueueBtn.disabled = flag;
    els.analyzeStoryBtn.disabled = flag;
    if (msg) {
      els.lcdOutput.textContent = msg;
      els.lcdSessionTag.textContent = "WORKING";
    } else if (state.phoneMode === "sms") {
      els.lcdSessionTag.textContent = "IDLE";
    }
  }

  function switchView(name) {
    if (!els.views[name]) return;
    state.view = name;
    Object.keys(els.views).forEach((k) => {
      els.views[k].classList.toggle("hidden", k !== name);
    });
    document.querySelectorAll(".nav-link").forEach((b) => {
      b.classList.toggle("active", b.dataset.nav === name);
    });
    if (name === "overview") {
      loadOverview();
      loadProtocol();
    } else if (name === "director") {
      loadProjects();
    } else if (name === "queue") {
      loadJobs(false);
    } else if (name === "library") {
      loadLibrary();
      loadOutbox();
    }
  }

  function updateLcdCounter() {
    const val = els.lcdInput.value;
    if (state.phoneMode === "sms") {
      const segs = Math.max(1, Math.ceil(val.length / 160));
      els.lcdCounter.textContent = `${val.length}/160 · ${segs} SMS`;
    } else {
      els.lcdCounter.textContent = `USSD · ${val.length} chars`;
    }
  }

  async function setPhoneMode(mode) {
    state.phoneMode = mode;
    const isSms = mode === "sms";
    els.modeSmsBtn.classList.toggle("active", isSms);
    els.modeSmsBtn.setAttribute("aria-selected", String(isSms));
    els.modeUssdBtn.classList.toggle("active", !isSms);
    els.modeUssdBtn.setAttribute("aria-selected", String(!isSms));
    els.lcdModeLabel.textContent = isSms ? "SMS" : "USSD";
    els.phoneSendBtn.textContent = isSms ? "Send SMS" : "Dial / Reply";
    els.lcdInput.value = "";
    updateLcdCounter();
    if (isSms) {
      els.lcdSessionTag.textContent = "IDLE";
      els.lcdOutput.textContent = "SMS ready. Send a script, HELP, LIST, or STATUS <id>.";
    } else {
      await sendUssd("*888#");
    }
  }

  function updateQualityUI() {
    const detail = state.activeJobDetail;
    const has2g = Boolean(detail && detail.video_2g_url);
    els.q2gBtn.disabled = !has2g;
    if (state.quality === "2g" && !has2g) state.quality = "hd";
    els.qHdBtn.classList.toggle("active", state.quality === "hd");
    els.q2gBtn.classList.toggle("active", state.quality === "2g");
    if (!detail || !detail.video_url) return;

    const url = state.quality === "2g" ? detail.video_2g_url : detail.video_url;
    if (els.videoPlayer.getAttribute("src") !== url) {
      els.videoPlayer.setAttribute("src", url);
      els.videoPlayer.load();
    }

    const hd = detail.meta.video_size_bytes || 0;
    const p2g = detail.meta.preview_2g_size_bytes || 0;
    if (hd && p2g) {
      const saved = Math.max(0, Math.round((1 - p2g / hd) * 100));
      els.bandwidthNote.textContent = `HD ${fmtBytes(hd)} · 2G Preview ${fmtBytes(p2g)} (${saved}% smaller)`;
    } else {
      els.bandwidthNote.textContent = `HD ${fmtBytes(hd)}`;
    }
  }

  async function loadJob(jobId) {
    try {
      const res = await fetch("/api/jobs/" + encodeURIComponent(jobId));
      if (!res.ok) return;
      const detail = await res.json();
      const meta = detail.meta;
      state.activeJobId = meta.job_id;
      state.activeJobDetail = detail;

      const dur = meta.duration_sec ? `${Number(meta.duration_sec).toFixed(1)}s` : "-";
      els.viewerTitle.textContent = `Film ${meta.job_id}`;
      els.viewerMeta.textContent =
        `${(meta.channel || "studio").toUpperCase()} · ${meta.scene_count || 0} scenes · ${dur} · token ${meta.download_token || "-"}`;

      if (detail.video_url) {
        els.downloadHdLink.href = detail.video_url;
        els.downloadHdLink.style.display = "inline-flex";
      } else {
        els.downloadHdLink.style.display = "none";
      }
      if (detail.video_2g_url) {
        els.download2gLink.href = detail.video_2g_url;
        els.download2gLink.style.display = "inline-flex";
      } else {
        els.download2gLink.style.display = "none";
      }
      if (detail.subtitles_url) {
        els.downloadSrtLink.href = detail.subtitles_url;
        els.downloadSrtLink.style.display = "inline-flex";
      } else {
        els.downloadSrtLink.style.display = "none";
      }

      updateQualityUI();

      const frames = detail.frames || [];
      els.frameCountLabel.textContent = `${frames.length} frame${frames.length === 1 ? "" : "s"}`;
      els.framesGrid.textContent = "";

      frames.forEach((url, idx) => {
        const scene = (meta.scenes || [])[idx] || {};
        const card = document.createElement("div");
        card.className = "frame-item";

        const img = document.createElement("img");
        img.src = url;
        img.alt = scene.title ? `Scene ${idx + 1}: ${scene.title}` : `Scene ${idx + 1}`;
        img.referrerPolicy = "no-referrer";

        const info = document.createElement("div");
        info.className = "frame-info";
        const title = document.createElement("div");
        title.className = "frame-title";
        title.textContent = `${idx + 1}. ${scene.title || "Scene " + (idx + 1)}`;
        const sm = document.createElement("div");
        sm.className = "frame-meta";
        sm.textContent = [scene.mood, scene.location, scene.camera ? scene.camera.replace("_", " ") : "", scene.duration_sec ? `${scene.duration_sec}s` : ""].filter(Boolean).join(" · ");

        info.append(title, sm);

        if (!meta.is_demo) {
          const actions = document.createElement("div");
          actions.className = "frame-actions";
          const regen = document.createElement("button");
          regen.type = "button";
          regen.className = "btn-secondary btn-sm";
          regen.textContent = "Regenerate";
          regen.addEventListener("click", async () => {
            regen.disabled = true;
            try {
              const r = await fetch(`/api/jobs/${encodeURIComponent(meta.job_id)}/scenes/${idx + 1}/regenerate`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ style: els.projStyle.value || "cinematic" }),
              });
              const d = await r.json();
              if (r.ok && d.frame_url) {
                img.src = d.frame_url;
                showNotice(`Regenerated scene ${idx + 1} frame.`, false);
              }
            } finally {
              regen.disabled = false;
            }
          });
          actions.append(regen);

          const varsBtn = document.createElement("button");
          varsBtn.type = "button";
          varsBtn.className = "btn-secondary btn-sm";
          varsBtn.textContent = "Variations";
          varsBtn.addEventListener("click", async () => {
            varsBtn.disabled = true;
            try {
              const r = await fetch(`/api/jobs/${encodeURIComponent(meta.job_id)}/scenes/${idx + 1}/variations`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ count: 3, style: els.projStyle.value || "cinematic" }),
              });
              const d = await r.json();
              if (r.ok && Array.isArray(d.variations) && d.variations.length > 0) {
                img.src = d.variations[0];
                showNotice(`Generated ${d.variations.length} style variations for scene ${idx + 1}.`, false);
              }
            } finally {
              varsBtn.disabled = false;
            }
          });
          actions.append(varsBtn);
          info.append(actions);
        }

        card.append(img, info);
        els.framesGrid.append(card);
      });

      if (Array.isArray(detail.logs)) {
        els.logsTitle.textContent = `Job Logs · ${meta.job_id}`;
        els.jobLogsBlock.textContent = detail.logs.length
          ? detail.logs.map((l) => `[${l.created_at}] ${l.level} (${l.stage}) ${l.message}`).join("\n")
          : "No structured logs recorded for this job.";
      }
    } catch {
      showNotice("Unable to load job details.", true);
    }
  }

  async function loadJobs(selectFirst) {
    try {
      const res = await fetch("/api/jobs");
      if (!res.ok) return;
      const data = await res.json();
      state.jobs = data.jobs || [];

      if (selectFirst && !state.activeJobId && state.jobs.length > 0) {
        const firstDone = state.jobs.find((j) => j.status === "COMPLETED") || state.jobs[0];
        await loadJob(firstDone.job_id);
      }

      renderQueueTable();

      const hasActive = state.jobs.some((j) =>
        ["PENDING", "VALIDATING", "PROCESSING", "GENERATING_SCENES", "GENERATING_IMAGES", "GENERATING_VIDEO", "RENDERING"].includes(j.status)
      );
      if (hasActive && !state.pollTimer) {
        state.pollTimer = setInterval(() => loadJobs(false), 1800);
      } else if (!hasActive && state.pollTimer) {
        clearInterval(state.pollTimer);
        state.pollTimer = null;
      }
    } catch {
      // ignore transient poll error
    }
  }

  function renderQueueTable() {
    els.queueBody.textContent = "";
    if (state.jobs.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 7;
      td.className = "empty-state";
      td.textContent = "No jobs in queue yet.";
      tr.append(td);
      els.queueBody.append(tr);
      return;
    }

    state.jobs.forEach((job) => {
      const id = job.job_id;
      const tr = document.createElement("tr");

      const tdId = document.createElement("td");
      const idBtn = document.createElement("button");
      idBtn.type = "button";
      idBtn.className = "job-link";
      idBtn.textContent = id;
      idBtn.addEventListener("click", () => loadJob(id));
      tdId.append(idBtn);

      const tdCh = document.createElement("td");
      tdCh.textContent = (job.channel || "studio").toUpperCase();

      const tdStatus = document.createElement("td");
      tdStatus.className = "mono";
      tdStatus.textContent = job.status || "COMPLETED";

      const tdProg = document.createElement("td");
      tdProg.className = "tabular";
      const track = document.createElement("span");
      track.className = "progress-track";
      const fill = document.createElement("span");
      fill.className = "progress-fill";
      fill.style.width = `${job.progress ?? 100}%`;
      track.append(fill);
      tdProg.append(track, `${job.progress ?? 100}%`);

      const tdStage = document.createElement("td");
      tdStage.textContent = job.stage_label || "-";

      const tdHd = document.createElement("td");
      tdHd.className = "num";
      tdHd.textContent = fmtBytes(job.video_size_bytes);

      const tdAct = document.createElement("td");
      if (job.status === "COMPLETED") {
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "btn-secondary btn-sm";
        openBtn.textContent = "Watch";
        openBtn.addEventListener("click", async () => {
          await loadJob(id);
          switchView("simulator");
        });
        tdAct.append(openBtn);
      } else if (["PENDING", "PROCESSING", "VALIDATING", "GENERATING_SCENES", "GENERATING_IMAGES", "GENERATING_VIDEO", "RENDERING"].includes(job.status)) {
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn-secondary btn-sm";
        cancelBtn.textContent = "Cancel";
        cancelBtn.addEventListener("click", async () => {
          await fetch(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" });
          loadJobs(false);
        });
        tdAct.append(cancelBtn);
      } else {
        tdAct.textContent = "-";
      }

      tr.append(tdId, tdCh, tdStatus, tdProg, tdStage, tdHd, tdAct);
      els.queueBody.append(tr);
    });
  }

  async function loadOverview() {
    const [anRes, prRes] = await Promise.all([
      fetch("/api/analytics"),
      fetch("/api/providers"),
    ]);
    if (anRes.ok) {
      const a = await anRes.json();
      const cards = [
        { label: "Projects", value: String(a.projectCount), sub: `${a.characterCount} extracted characters` },
        { label: "Completed Films", value: String(a.jobsByStatus?.COMPLETED || 0), sub: `${a.totalDurationSec}s total runtime` },
        { label: "2G Bandwidth Saved", value: `${a.savings_2g_pct}%`, sub: `${fmtBytes(a.totalHdBytes)} HD -> ${fmtBytes(a.total2gBytes)} 2G` },
        { label: "Storage Used", value: fmtBytes(a.storage?.totalBytes || 0), sub: `${a.smsCount} logged SMS messages` },
      ];
      els.overviewMetrics.textContent = "";
      cards.forEach((c) => {
        const cell = document.createElement("div");
        cell.className = "metric-cell";
        const l = document.createElement("div");
        l.className = "metric-label";
        l.textContent = c.label;
        const v = document.createElement("div");
        v.className = "metric-value";
        v.textContent = c.value;
        const s = document.createElement("div");
        s.className = "metric-sub";
        s.textContent = c.sub;
        cell.append(l, v, s);
        els.overviewMetrics.append(cell);
      });
    }

    if (prRes.ok) {
      const p = await prRes.json();
      els.providersBody.textContent = "";
      Object.keys(p).forEach((group) => {
        (p[group] || []).forEach((item) => {
          const tr = document.createElement("tr");
          const tdG = document.createElement("td");
          tdG.textContent = group.toUpperCase();
          const tdN = document.createElement("td");
          tdN.textContent = item.name;
          const tdM = document.createElement("td");
          tdM.textContent = item.mode;
          const tdS = document.createElement("td");
          tdS.className = "mono";
          tdS.style.color = item.configured ? "var(--ok)" : "var(--text-muted)";
          tdS.textContent = item.configured ? "ACTIVE" : "ENV UNSET";
          tr.append(tdG, tdN, tdM, tdS);
          els.providersBody.append(tr);
        });
      });
    }
  }

  async function loadProtocol() {
    const res = await fetch("/api/protocol");
    if (!res.ok) return;
    const data = await res.json();
    els.curlCodeBlock.textContent = data.curl_example || "";
    els.termuxCodeBlock.textContent = data.termux_setup || "";
  }

  function renderBlueprint(characters, scenes) {
    els.charactersList.textContent = "";
    if (!characters || characters.length === 0) {
      els.charactersList.className = "empty-state";
      els.charactersList.textContent = "No characters extracted.";
    } else {
      els.charactersList.className = "";
      characters.forEach((c) => {
        const row = document.createElement("div");
        row.className = "item-row";
        const t = document.createElement("div");
        t.className = "item-title";
        t.textContent = `${c.name} · ${c.role}`;
        const d = document.createElement("div");
        d.className = "item-desc";
        d.textContent = `${c.appearance} · Wardrobe: ${c.wardrobe}`;
        const m = document.createElement("div");
        m.className = "item-meta";
        m.textContent = `Voice profile: ${c.voice_profile}`;
        row.append(t, d, m);
        els.charactersList.append(row);
      });
    }

    els.blueprintScenesList.textContent = "";
    if (!scenes || scenes.length === 0) {
      els.blueprintScenesList.className = "empty-state";
      els.blueprintScenesList.textContent = "No scenes generated yet.";
    } else {
      els.blueprintScenesList.className = "";
      scenes.forEach((s) => {
        const row = document.createElement("div");
        row.className = "item-row";
        const t = document.createElement("div");
        t.className = "item-title";
        t.textContent = `${s.index}. ${s.title}`;
        const d = document.createElement("div");
        d.className = "item-desc";
        d.textContent = s.description;
        const m1 = document.createElement("div");
        m1.className = "item-meta";
        m1.textContent = `${s.location || "Horizon"} · ${s.mood} · ${s.camera_angle || ""} · ${s.camera || s.camera_movement || ""} · ${s.duration_sec}s · ${s.transition || "fade"}`;
        const m2 = document.createElement("div");
        m2.className = "item-meta";
        m2.textContent = `Lighting: ${s.lighting || "-"} · SFX: ${s.sfx || "-"}`;
        row.append(t, d, m1, m2);
        els.blueprintScenesList.append(row);
      });
    }
  }

  async function loadProjects() {
    const res = await fetch("/api/projects");
    if (!res.ok) return;
    const data = await res.json();
    state.projects = data.projects || [];
    els.projSelect.textContent = "";
    const blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "New project...";
    els.projSelect.append(blank);

    state.projects.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.title} (${p.scene_count} scenes)`;
      els.projSelect.append(opt);
    });

    if (state.projects.length > 0 && !els.projTitle.value) {
      await loadProjectDetail(state.projects[0].id);
      els.projSelect.value = state.projects[0].id;
    }
  }

  async function loadProjectDetail(projectId) {
    if (!projectId) {
      els.projTitle.value = "";
      return;
    }
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`);
    if (!res.ok) return;
    const data = await res.json();
    const p = data.project;
    els.projTitle.value = p.title;
    els.projScript.value = p.script;
    els.projStyle.value = p.style || "cinematic";
    els.projResolution.value = p.resolution || "720p";
    els.projAspect.value = p.aspect_ratio || "16:9";
    els.projGrade.value = p.color_grade || "midnight_gold";
    els.projAudio.checked = Boolean(p.enable_audio);
    els.projSubtitles.checked = Boolean(p.enable_subtitles);
    renderBlueprint(data.characters, data.scenes);
  }

  async function loadLibrary() {
    const res = await fetch("/api/videos");
    if (!res.ok) return;
    const data = await res.json();
    const q = (els.librarySearch.value || "").trim().toLowerCase();
    const videos = (data.videos || []).filter((v) =>
      !q || v.id.toLowerCase().includes(q) || (v.script_preview || "").toLowerCase().includes(q)
    );
    els.libraryCountMeta.textContent = `${videos.length} video${videos.length === 1 ? "" : "s"}`;
    els.libraryBody.textContent = "";

    if (videos.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 7;
      td.className = "empty-state";
      td.textContent = "No completed videos match your search.";
      tr.append(td);
      els.libraryBody.append(tr);
      return;
    }

    videos.forEach((v) => {
      const tr = document.createElement("tr");
      const tdThumb = document.createElement("td");
      if (v.thumb_url) {
        const img = document.createElement("img");
        img.src = v.thumb_url;
        img.alt = v.id;
        img.className = "thumb-mini";
        img.referrerPolicy = "no-referrer";
        tdThumb.append(img);
      } else {
        tdThumb.textContent = "-";
      }

      const tdId = document.createElement("td");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "job-link";
      btn.textContent = v.id;
      btn.addEventListener("click", async () => {
        await loadJob(v.id);
        switchView("simulator");
      });
      tdId.append(btn);

      const tdCh = document.createElement("td");
      tdCh.textContent = (v.channel || "studio").toUpperCase();
      const tdPrev = document.createElement("td");
      tdPrev.textContent = (v.script_preview || "").slice(0, 52);
      const tdHd = document.createElement("td");
      tdHd.className = "num";
      tdHd.textContent = fmtBytes(v.video_size_bytes);
      const td2g = document.createElement("td");
      td2g.className = "num";
      td2g.textContent = v.preview_2g_size_bytes ? fmtBytes(v.preview_2g_size_bytes) : "-";

      const tdAct = document.createElement("td");
      const signBtn = document.createElement("button");
      signBtn.type = "button";
      signBtn.className = "btn-secondary btn-sm";
      signBtn.textContent = "Signed URL";
      signBtn.addEventListener("click", async () => {
        const r = await fetch(`/api/videos/${encodeURIComponent(v.id)}/signed-url?variant=hd`);
        const d = await r.json();
        if (r.ok && d.url) {
          const full = location.origin + d.url;
          await navigator.clipboard.writeText(full).catch(() => {});
          showNotice(`Signed link copied (valid until ${d.expires_at_utc.slice(11, 19)} UTC).`, false);
        }
      });
      tdAct.append(signBtn);

      tr.append(tdThumb, tdId, tdCh, tdPrev, tdHd, td2g, tdAct);
      els.libraryBody.append(tr);
    });
  }

  async function loadOutbox() {
    const res = await fetch("/api/outbox");
    if (!res.ok) return;
    const data = await res.json();
    const entries = data.entries || [];
    els.outboxBody.textContent = "";

    if (entries.length === 0) {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 4;
      td.className = "empty-state";
      td.textContent = "No SMS messages logged yet.";
      tr.append(td);
      els.outboxBody.append(tr);
      return;
    }

    entries.forEach((e) => {
      const tr = document.createElement("tr");
      const tdTs = document.createElement("td");
      tdTs.className = "mono";
      tdTs.textContent = String(e.ts || "-").slice(0, 19).replace("T", " ");
      const tdFrom = document.createElement("td");
      tdFrom.className = "mono";
      tdFrom.textContent = e.from || "unknown";
      const tdBody = document.createElement("td");
      tdBody.textContent = (e.received || "").slice(0, 68);
      const tdJob = document.createElement("td");
      if (e.job_id) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "job-link";
        b.textContent = e.job_id;
        b.addEventListener("click", async () => {
          await loadJob(e.job_id);
          switchView("simulator");
        });
        tdJob.append(b);
      } else {
        tdJob.textContent = "-";
      }
      tr.append(tdTs, tdFrom, tdBody, tdJob);
      els.outboxBody.append(tr);
    });
  }

  async function sendSms(overrideText) {
    const text = (overrideText ?? els.lcdInput.value).trim();
    if (!text) {
      els.lcdOutput.textContent = "Type a script or HELP first.";
      return;
    }
    hideNotice();
    setBusy(true, "Sending to gateway...\nBreaking scenes & rendering MP4...");
    try {
      const res = await fetch("/api/sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: "+919876543210", body: text }),
      });
      const data = await res.json();
      if (!res.ok) {
        els.lcdOutput.textContent = "ERROR: " + (data.error || res.statusText);
        showNotice(data.error || "SMS error", true);
        return;
      }
      els.lcdOutput.textContent = data.reply || "Done.";
      if (data.duplicate) {
        showNotice("Duplicate SMS detected — returned cached reply without re-rendering.", false);
      }
      if (data.job && data.job.job_id) {
        await loadJobs(false);
        await loadJob(data.job.job_id);
        showNotice(`Film ${data.job.job_id} rendered (${data.job.scene_count} scenes).`, false);
      }
    } catch {
      els.lcdOutput.textContent = "Network error.";
      showNotice("Failed to reach SMS gateway.", true);
    } finally {
      setBusy(false);
    }
  }

  async function sendUssd(overrideText) {
    const text = (overrideText ?? els.lcdInput.value).trim();
    hideNotice();
    const mayRender = text && text !== "*888#" && text !== "0";
    if (mayRender) setBusy(true, "Processing USSD...");
    try {
      const res = await fetch("/api/ussd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId: state.ussdSessionId, from: "+919876543210", text }),
      });
      const data = await res.json();
      if (!res.ok) {
        els.lcdOutput.textContent = "USSD Error";
        return;
      }
      els.lcdOutput.textContent = data.text || "";
      els.lcdSessionTag.textContent = data.prefix || "END";
      els.lcdInput.value = "";
      updateLcdCounter();
      if (data.job && data.job.job_id) {
        await loadJobs(false);
        await loadJob(data.job.job_id);
        showNotice(`USSD film ${data.job.job_id} ready in Screening Room.`, false);
      }
    } finally {
      setBusy(false);
    }
  }

  // Event Wiring
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      switchView(el.dataset.nav);
    });
  });

  els.topNewProjectBtn.addEventListener("click", () => {
    switchView("director");
    els.projSelect.value = "";
    els.projTitle.focus();
  });

  els.noticeClose.addEventListener("click", hideNotice);
  els.modeSmsBtn.addEventListener("click", () => setPhoneMode("sms"));
  els.modeUssdBtn.addEventListener("click", () => setPhoneMode("ussd"));
  els.lcdInput.addEventListener("input", updateLcdCounter);

  els.phoneSendBtn.addEventListener("click", () => {
    if (state.phoneMode === "sms") sendSms();
    else sendUssd();
  });

  els.phoneClearBtn.addEventListener("click", () => {
    els.lcdInput.value = "";
    updateLcdCounter();
    if (state.phoneMode === "ussd") sendUssd("*888#");
    else els.lcdOutput.textContent = "Cleared. Type a script or HELP.";
  });

  document.querySelectorAll(".key-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.key;
      if (k === "*" && state.phoneMode === "sms") { setPhoneMode("ussd"); return; }
      if (k === "#") { if (state.phoneMode === "ussd") sendUssd(); else sendSms(); return; }
      els.lcdInput.value += k;
      updateLcdCounter();
    });
  });

  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.preset;
      if (!PRESETS[key]) return;
      if (state.phoneMode !== "sms") {
        setPhoneMode("sms").then(() => { els.lcdInput.value = PRESETS[key]; updateLcdCounter(); });
      } else {
        els.lcdInput.value = PRESETS[key];
        updateLcdCounter();
      }
    });
  });

  els.qHdBtn.addEventListener("click", () => { state.quality = "hd"; updateQualityUI(); });
  els.q2gBtn.addEventListener("click", () => { state.quality = "2g"; updateQualityUI(); });

  els.copySignedHdBtn.addEventListener("click", async () => {
    if (!state.activeJobId) return;
    const r = await fetch(`/api/videos/${encodeURIComponent(state.activeJobId)}/signed-url?variant=hd`);
    const d = await r.json();
    if (r.ok && d.url) {
      await navigator.clipboard.writeText(location.origin + d.url).catch(() => {});
      showNotice(`Expiring signed download link copied.`, false);
    }
  });

  els.projSelect.addEventListener("change", () => loadProjectDetail(els.projSelect.value));

  els.projPreset.addEventListener("change", () => {
    const p = els.projPreset.value;
    if (p === "web_hd") {
      els.projResolution.value = "720p";
      els.projAspect.value = "16:9";
      els.projGrade.value = "midnight_gold";
      els.projTransition.value = "xfade_dissolve";
    } else if (p === "social_vertical") {
      els.projResolution.value = "1080p";
      els.projAspect.value = "9:16";
      els.projGrade.value = "teal_orange";
      els.projTransition.value = "xfade_wipe";
    } else if (p === "cinema_4k") {
      els.projResolution.value = "2160p";
      els.projAspect.value = "16:9";
      els.projGrade.value = "midnight_gold";
      els.projTransition.value = "xfade_dissolve";
    } else if (p === "sms_2g") {
      els.projResolution.value = "480p";
      els.projAspect.value = "16:9";
      els.projGrade.value = "raw";
      els.projTransition.value = "fade";
    }
  });

  els.analyzeStoryBtn.addEventListener("click", async () => {
    const res = await fetch("/api/scenes/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        script: els.projScript.value,
        max_scenes: Number(els.projScenes.value),
        style: els.projStyle.value,
      }),
    });
    const d = await res.json();
    if (res.ok) {
      if (!els.projTitle.value.trim()) els.projTitle.value = d.title || "Untitled Film";
      renderBlueprint(d.characters, d.scenes);
    }
  });

  els.saveAndQueueBtn.addEventListener("click", async () => {
    const script = els.projScript.value.trim();
    if (!script) {
      showNotice("Enter a script before queuing a render.", true);
      return;
    }
    setBusy(true);
    try {
      const pRes = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: els.projTitle.value.trim() || "Untitled Film",
          script,
          style: els.projStyle.value,
          max_scenes: Number(els.projScenes.value),
          resolution: els.projResolution.value,
          aspect_ratio: els.projAspect.value,
          color_grade: els.projGrade.value,
          enable_audio: els.projAudio.checked,
          enable_subtitles: els.projSubtitles.checked,
        }),
      });
      const pData = await pRes.json();
      if (!pRes.ok) {
        showNotice(pData.error || "Project creation failed.", true);
        return;
      }

      const gRes = await fetch(`/api/projects/${encodeURIComponent(pData.project.id)}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          max_scenes: Number(els.projScenes.value),
          style: els.projStyle.value,
          preset: els.projPreset.value,
          resolution: els.projResolution.value,
          aspect_ratio: els.projAspect.value,
          color_grade: els.projGrade.value,
          transition: els.projTransition.value,
          watermark_text: els.projWatermark.value.trim(),
          include_intro_outro: els.projIntroOutro.checked,
          enable_audio: els.projAudio.checked,
          enable_sfx: els.projSfx.checked,
          enable_subtitles: els.projSubtitles.checked,
        }),
      });
      const gData = await gRes.json();
      if (!gRes.ok) {
        showNotice(gData.error || "Failed to enqueue render.", true);
        return;
      }
      showNotice(`Queued background render ${gData.job.id} (${els.projResolution.value} ${els.projAspect.value}).`, false);
      await loadJobs(false);
      switchView("queue");
    } finally {
      setBusy(false);
    }
  });

  els.refreshQueueBtn.addEventListener("click", () => loadJobs(false));
  els.refreshOutboxBtn.addEventListener("click", loadOutbox);
  els.librarySearch.addEventListener("input", loadLibrary);

  els.pingHealthBtn.addEventListener("click", async () => {
    const t0 = performance.now();
    const res = await fetch("/api/health");
    const data = await res.json();
    els.healthResult.textContent = `HTTP ${res.status} (${Math.round(performance.now() - t0)} ms)\n` + JSON.stringify(data, null, 2);
  });

  els.copyCurlBtn.addEventListener("click", () =>
    navigator.clipboard.writeText(els.curlCodeBlock.textContent).then(() => showNotice("cURL copied.", false))
  );
  els.copyTermuxBtn.addEventListener("click", () =>
    navigator.clipboard.writeText(els.termuxCodeBlock.textContent).then(() => showNotice("Termux command copied.", false))
  );

  // Cloud Dynasty motion language (respects prefers-reduced-motion)
  const scrollBar = document.getElementById("scrollProgress");
  if (scrollBar) {
    const updateProgress = () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      const pct = h > 0 ? Math.min(100, Math.max(0, (window.scrollY / h) * 100)) : 0;
      scrollBar.style.width = pct.toFixed(2) + "%";
    };
    window.addEventListener("scroll", updateProgress, { passive: true });
    updateProgress();
  }

  const prefersReduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const reveals = document.querySelectorAll(".reveal");
  if (prefersReduced || !("IntersectionObserver" in window)) {
    reveals.forEach((el) => el.classList.add("is-visible"));
  } else {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            obs.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    reveals.forEach((el) => obs.observe(el));
  }

  document.querySelectorAll("[data-footer-nav]").forEach((btn) => {
    btn.addEventListener("click", () => {
      switchView(btn.dataset.footerNav);
      window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
    });
  });

  const discoverBtn = document.getElementById("discoverVisionBtn");
  if (discoverBtn) {
    discoverBtn.addEventListener("click", () => {
      switchView("director");
      window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
    });
  }

  // Boot
  updateLcdCounter();
  loadJobs(true);
  loadOverview();
  loadProtocol();
})();
