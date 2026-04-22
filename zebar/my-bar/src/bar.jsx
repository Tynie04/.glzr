      import React, {
        useState,
        useEffect,
        useRef,
        useCallback,
        useMemo,
      } from "react";
      import { createRoot } from "react-dom/client";
      import * as zebar from "zebar";
      import { getCurrentWindow } from "@tauri-apps/api/window";
      import { LogicalSize } from "@tauri-apps/api/dpi";

      const BAR_H = 40;
      const POPUP_H = 440;
      const tauriWin = getCurrentWindow();

      const providers = zebar.createProviderGroup({
        glazewm: { type: "glazewm" },
        cpu: { type: "cpu", refreshInterval: 5000 },
        memory: { type: "memory", refreshInterval: 10000 },
        audio: { type: "audio" },
        battery: { type: "battery", refreshInterval: 30000 },
        disk: { type: "disk", refreshInterval: 60000 },
        network: { type: "network", refreshInterval: 10000 },
        media: { type: "media" },
        host: { type: "host", refreshInterval: 60000 },
      });

      /* ── Utilities ──────────────────────────────────────────────────── */
      function fmtBytes(b) {
        if (!b || b <= 0) return "—";
        const gb = b / 1_073_741_824;
        if (gb >= 1) return `${gb.toFixed(1)} GB`;
        const mb = b / 1_048_576;
        if (mb >= 1) return `${mb.toFixed(0)} MB`;
        return `${(b / 1024).toFixed(0)} KB`;
      }

      function fmtUptime(secs) {
        if (!secs || secs <= 0) return "—";
        const d = Math.floor(secs / 86400);
        const h = Math.floor((secs % 86400) / 3600);
        const m = Math.floor((secs % 3600) / 60);
        return d > 0 ? `${d}d ${h}h ${m}m` : h > 0 ? `${h}h ${m}m` : `${m}m`;
      }

      function fmtBootTime(ts) {
        if (!ts) return "—";
        const d = new Date(ts * 1000);
        return d.toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
      }

      function fmtMsToHumanDuration(ms) {
        if (!ms || ms <= 0) return "—";
        const totalSeconds = Math.floor(ms / 1000);
        const days = Math.floor(totalSeconds / 86400);
        const hours = Math.floor((totalSeconds % 86400) / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;

        const parts = [];
        if (days > 0) parts.push(`${days}d`);
        if (hours > 0 || days > 0) parts.push(`${hours}h`);
        if (minutes > 0 || hours > 0 || days > 0) parts.push(`${minutes}m`);
        if (parts.length === 0) parts.push(`${seconds}s`);
        return parts.join(" ");
      }

      function fmtUptimeSmart(v) {
        if (!v || v <= 0) return "—";
        const ms = v > 10_000_000 ? v : v * 1000;
        return fmtMsToHumanDuration(ms);
      }

      function fmtClockTimeSmart(v) {
        if (!v || v <= 0) return "—";
        const ms = v > 10_000_000_000 ? v : v * 1000;
        return new Date(ms).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
      }

      function fmtDateTimeSmart(v) {
        if (!v || v <= 0) return "—";
        const ms = v > 10_000_000_000 ? v : v * 1000;
        return new Date(ms).toLocaleString([], {
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
      }

      function fmtHzToGhz(v) {
        if (!v || v <= 0) return "—";
        return v > 100 ? `${(v / 1000).toFixed(2)} GHz` : `${v.toFixed(2)} GHz`;
      }

      function fmtSpeed(bytesPerSecond) {
        if (bytesPerSecond == null || bytesPerSecond < 0) return "N/A";
        if (bytesPerSecond === 0) return "0 Mbps";
        const bps = bytesPerSecond * 8;
        if (bps >= 1_000_000) return `${(bps / 1_000_000).toFixed(2)} Mbps`;
        if (bps >= 1_000) return `${(bps / 1_000).toFixed(2)} Kbps`;
        return `${bps.toFixed(2)} bps`;
      }

      function fmtMeasure(measure) {
        if (!measure) return "N/A";
        if (typeof measure === "number") return fmtBytes(measure);
        if (typeof measure.iecValue === "number" && measure.iecUnit) {
          return `${measure.iecValue.toFixed(2)} ${measure.iecUnit}`;
        }
        if (typeof measure.bytes === "number") return fmtBytes(measure.bytes);
        return "N/A";
      }

      function pct(n) {
        if (n == null || Number.isNaN(n)) return 0;
        return Math.max(0, Math.min(100, Math.round(n)));
      }

      function barColor(p) {
        return p > 85
          ? "var(--danger)"
          : p > 65
            ? "var(--warn)"
            : "var(--accent-bright)";
      }

      function batteryColor(p) {
        return p < 20
          ? "var(--danger)"
          : p < 45
            ? "var(--warn)"
            : "var(--accent-bright)";
      }

      function batteryIcon(pct, isCharging) {
        if (isCharging) return "nf-md-battery_charging";
        if (pct >= 90) return "nf-md-battery";
        if (pct >= 70) return "nf-md-battery_70";
        if (pct >= 40) return "nf-md-battery_40";
        if (pct >= 15) return "nf-md-battery_20";
        return "nf-md-battery_alert";
      }

      function pickPreferredSession(media) {
        const sessions = media?.allSessions?.length
          ? media.allSessions
          : media?.currentSession
            ? [media.currentSession]
            : [];

        if (!sessions.length) return null;

        function sessionText(s) {
          const known = [
            s?.sourceAppUserModelId,
            s?.appUserModelId,
            s?.appId,
            s?.appName,
            s?.source,
            s?.title,
            s?.artist,
            s?.albumTitle,
            s?.albumArtist,
            s?.url,
            s?.website,
            s?.domain,
          ];

          const inferred = Object.entries(s ?? {}).flatMap(([k, v]) => {
            const t = typeof v;
            if (t === "string" || t === "number" || t === "boolean") {
              return [k, String(v)];
            }
            return [];
          });

          return [...known, ...inferred]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
        }

        function baseRank(s) {
          const t = sessionText(s);

          // Priority: Spotify -> YouTube -> browser sources -> anything else.
          if (t.includes("spotify") || t.includes("open.spotify")) return 0;
          if (
            t.includes("youtube") ||
            t.includes("youtu.be") ||
            t.includes("music.youtube") ||
            t.includes("ytmusic") ||
            t.includes("yt music")
          ) {
            return 1;
          }

          // Keep Twitch from outranking browser/PWA music sessions.
          if (t.includes("twitch")) return 3;

          if (
            t.includes("chrome") ||
            t.includes("msedge") ||
            t.includes("edge") ||
            t.includes("firefox") ||
            t.includes("brave") ||
            t.includes("opera") ||
            t.includes("browser") ||
            t.includes("webapp") ||
            t.includes("pwa")
          ) {
            return 2;
          }

          return 3;
        }

        function isBrowserLike(s) {
          const t = sessionText(s);
          return (
            t.includes("chrome") ||
            t.includes("msedge") ||
            t.includes("edge") ||
            t.includes("firefox") ||
            t.includes("brave") ||
            t.includes("opera") ||
            t.includes("browser") ||
            t.includes("webapp") ||
            t.includes("pwa")
          );
        }

        function isTwitch(s) {
          return sessionText(s).includes("twitch");
        }

        function tieBreakScore(s) {
          let score = 0;
          const browserLike = isBrowserLike(s);
          const twitch = isTwitch(s);

          // Prefer active playback when priority tiers are equal.
          if (s?.isPlaying) score += 100;

          // Music sessions are usually better for this widget than generic video tabs.
          if (s?.artist) score += 20;
          if (s?.albumTitle) score += 10;

          // If we can't identify YouTube explicitly, prefer non-Twitch browser sessions.
          if (browserLike && !twitch) score += 25;

          // Strongly de-prioritize Twitch so YT PWA wins in browser-vs-browser contention.
          if (twitch) score -= 120;

          // Minor boost if this session is actually progressing.
          if ((s?.position ?? 0) > 0) score += 2;

          // Song-like durations usually indicate music, which is preferred in this bar.
          if ((s?.endTime ?? 0) > 60 && (s?.endTime ?? 0) < 1500) score += 8;

          return score;
        }

        // If any session is actively playing, only rank those.
        // This ensures paused high-priority apps (e.g. Spotify) do not block
        // lower-priority but currently playing sources (e.g. YouTube/browser).
        const activeSessions = sessions.filter((s) => !!s?.isPlaying);
        const selectionPool =
          activeSessions.length > 0 ? activeSessions : sessions;

        return [...selectionPool].sort((a, b) => {
          const rankDiff = baseRank(a) - baseRank(b);
          if (rankDiff !== 0) return rankDiff;

          return tieBreakScore(b) - tieBreakScore(a);
        })[0];
      }

      /* ── Copy button ────────────────────────────────────────────────── */
      function CopyBtn({ text }) {
        const [ok, setOk] = useState(false);
        async function copy(e) {
          e.stopPropagation();
          try {
            await navigator.clipboard.writeText(text);
            setOk(true);
            setTimeout(() => setOk(false), 1400);
          } catch (_) {}
        }
        return (
          <button
            className={`copy-btn${ok ? " copied" : ""}`}
            onClick={copy}
            title="Copy"
          >
            {ok ? "✓" : "⎘"}
          </button>
        );
      }

      /* ── App ────────────────────────────────────────────────────────── */
      function App() {
        const [out, setOut] = useState(providers.outputMap);
        const [batteryStale, setBatteryStale] = useState(false);
        const [popup, setPopup] = useState(null);
        const lastBatteryTs = useRef(Date.now());

        useEffect(() => {
          providers.onOutput(() =>
            setOut((prev) => {
              const next = { ...providers.outputMap };
              if (!next.battery && prev.battery) {
                next.battery = prev.battery;
                setBatteryStale(true);
              } else if (next.battery) {
                setBatteryStale(false);
                lastBatteryTs.current = Date.now();
              }
              return next;
            }),
          );
          providers.onError((errorMap) => {
            if (errorMap.battery) {
              console.warn(
                `[zebar/battery] Provider error at ${new Date().toISOString()}:`,
                errorMap.battery,
              );
              providers.raw.battery.restart().catch(() => {});
            }
          });
        }, []);

        useEffect(() => {
          const id = setInterval(() => {
            if (Date.now() - lastBatteryTs.current > 90_000) {
              console.warn("[zebar/battery] Watchdog: no reading in 90s, restarting provider");
              providers.raw.battery.restart().catch(() => {});
            }
          }, 60_000);
          return () => clearInterval(id);
        }, []);

        const openPopup = useCallback(async (name) => {
          try {
            await tauriWin.setSize(
              new LogicalSize(window.screen.width, POPUP_H),
            );
          } catch (_) {}
          setPopup(name);
        }, []);

        const closePopup = useCallback(async () => {
          setPopup(null);
          try {
            await tauriWin.setSize(new LogicalSize(window.screen.width, BAR_H));
          } catch (_) {}
        }, []);

        const togglePopup = useCallback(
          (name) => {
            popup === name ? closePopup() : openPopup(name);
          },
          [popup, openPopup, closePopup],
        );

        useEffect(() => {
          function onDown(e) {
            if (!e.target.closest("[data-popup-root]")) closePopup();
          }
          document.addEventListener("mousedown", onDown, true);
          return () => document.removeEventListener("mousedown", onDown, true);
        }, [closePopup]);

        const preferredSession = useMemo(
          () => pickPreferredSession(out.media),
          [out.media],
        );
        const hasMedia = !!preferredSession;

        return (
          <div className="bar">
            {/* Left */}
            <div className="left">
              {out.glazewm && (
                <div className="workspaces">
                  {out.glazewm.currentWorkspaces.map((ws) => (
                    <button
                      key={ws.name}
                      className={`workspace${ws.hasFocus ? " focused" : ""}`}
                      onClick={() =>
                        out.glazewm.runCommand(`focus --workspace ${ws.name}`)
                      }
                    >
                      {ws.displayName ?? ws.name}
                    </button>
                  ))}
                </div>
              )}
              {out.glazewm?.isPaused && (
                <button
                  className="badge"
                  onClick={() => out.glazewm.runCommand("wm-toggle-pause")}
                >
                  PAUSED
                </button>
              )}
              {out.glazewm?.bindingModes?.map((bm) => (
                <button
                  key={bm.name}
                  className="badge"
                  onClick={() =>
                    out.glazewm.runCommand(
                      `wm-disable-binding-mode --name ${bm.name}`,
                    )
                  }
                >
                  {bm.displayName ?? bm.name}
                </button>
              ))}
            </div>

            {/* Center */}
            <div className="center">
              <ClockWidget popup={popup} togglePopup={togglePopup} />
            </div>

            {/* Right */}
            <div className="right">
              {hasMedia && (
                <MediaWidget
                  media={out.media}
                  preferredSession={preferredSession}
                  popup={popup}
                  togglePopup={togglePopup}
                />
              )}
              {hasMedia && <div className="sep" />}

              <StatsWidget
                cpu={out.cpu}
                memory={out.memory}
                battery={out.battery}
                batteryStale={batteryStale}
                disk={out.disk}
                host={out.host}
                network={out.network}
                popup={popup}
                togglePopup={togglePopup}
              />
              <div className="sep" />

              <VolumeWidget
                audio={out.audio}
                popup={popup}
                togglePopup={togglePopup}
              />

              <div className="sep" />

              <WifiWidget network={out.network} />

              {out.glazewm?.tilingDirection !== undefined && (
                <>
                  <div className="sep" />
                  <button
                    className={`tiling-btn nf ${out.glazewm.tilingDirection === "horizontal" ? "nf-md-swap_horizontal" : "nf-md-swap_vertical"}`}
                    title="Toggle tiling direction"
                    onClick={() =>
                      out.glazewm.runCommand("toggle-tiling-direction")
                    }
                  />
                </>
              )}
            </div>
          </div>
        );
      }

      /* ── Clock ──────────────────────────────────────────────────────── */
      const ClockWidget = React.memo(function ClockWidget({
        popup,
        togglePopup,
      }) {
        const todayReal = new Date();
        const [now, setNow] = useState(todayReal);
        const [calYear, setCalYear] = useState(todayReal.getFullYear());
        const [calMonth, setCalMonth] = useState(todayReal.getMonth());

        useEffect(() => {
          function scheduleNextTick() {
            const ms = (60 - new Date().getSeconds()) * 1000;
            return setTimeout(() => {
              setNow(new Date());
              const id = setInterval(() => setNow(new Date()), 60000);
              return id;
            }, ms);
          }

          let intervalId = null;
          const timeoutId = setTimeout(
            () => {
              setNow(new Date());
              intervalId = setInterval(() => setNow(new Date()), 60000);
            },
            (60 - new Date().getSeconds()) * 1000,
          );

          return () => {
            clearTimeout(timeoutId);
            if (intervalId) clearInterval(intervalId);
          };
        }, []);

        const time = now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        const open = popup === "clock";
        const tDay = now.getDate(),
          tMo = now.getMonth(),
          tYr = now.getFullYear();

        // JS getDay(): 0=Sun..6=Sat; remap so Monday is index 0.
        const firstDow = (new Date(calYear, calMonth, 1).getDay() + 6) % 7;
        const daysInMo = new Date(calYear, calMonth + 1, 0).getDate();
        const monthName = new Date(calYear, calMonth, 1).toLocaleString(
          "default",
          { month: "long" },
        );
        const cells = [
          ...Array(firstDow).fill(null),
          ...Array.from({ length: daysInMo }, (_, i) => i + 1),
        ];

        function prevMonth() {
          calMonth === 0
            ? (setCalYear((y) => y - 1), setCalMonth(11))
            : setCalMonth((m) => m - 1);
        }
        function nextMonth() {
          calMonth === 11
            ? (setCalYear((y) => y + 1), setCalMonth(0))
            : setCalMonth((m) => m + 1);
        }

        return (
          <div data-popup-root>
            <button className="clock-btn" onClick={() => togglePopup("clock")}>
              {time}
            </button>
            {open && (
              <div className="popup calendar-popup">
                <div className="cal-nav">
                  <button className="cal-nav-btn" onClick={prevMonth}>
                    ‹
                  </button>
                  <span className="cal-header">
                    {monthName} {calYear}
                  </span>
                  <button className="cal-nav-btn" onClick={nextMonth}>
                    ›
                  </button>
                </div>
                <div className="cal-grid">
                  {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
                    <span key={d} className="cal-dow">
                      {d}
                    </span>
                  ))}
                  {cells.map((d, i) => {
                    const isToday =
                      d !== null &&
                      d === tDay &&
                      calMonth === tMo &&
                      calYear === tYr;
                    const isPast =
                      d !== null &&
                      new Date(calYear, calMonth, d) < new Date(tYr, tMo, tDay);
                    return (
                      <span
                        key={i}
                        className={[
                          "cal-day",
                          isToday ? "today" : "",
                          isPast && !isToday ? "in-past" : "",
                          d == null ? "empty" : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {d ?? ""}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        );
      });

      /* ── Album art ─────────────────────────────────────────────────── */
      const artCache = new Map();

      function useAlbumArt(title, artist, albumTitle) {
        const [url, setUrl] = useState(null);

        const key = [title ?? "", artist ?? "", albumTitle ?? ""].join("||");

        useEffect(() => {
          if (!title && !artist) { setUrl(null); return; }
          if (artCache.has(key)) { setUrl(artCache.get(key)); return; }

          let cancelled = false;
          const term = [artist, title, albumTitle].filter(Boolean).join(" ");
          fetch(
            `https://itunes.apple.com/search?media=music&entity=song&limit=1&term=${encodeURIComponent(term)}`
          )
            .then((r) => r.json())
            .then((data) => {
              if (cancelled) return;
              const raw = data?.results?.[0]?.artworkUrl100 ?? null;
              const result = raw ? raw.replace("100x100bb", "300x300bb") : null;
              artCache.set(key, result);
              setUrl(result);
            })
            .catch(() => { if (!cancelled) { artCache.set(key, null); setUrl(null); } });

          return () => { cancelled = true; };
        }, [key]);

        return url;
      }

      /* ── Media ──────────────────────────────────────────────────────── */
      const MediaWidget = React.memo(function MediaWidget({
        media,
        preferredSession,
        popup,
        togglePopup,
      }) {
        const sessions = media?.allSessions?.length
          ? media.allSessions
          : media?.currentSession
            ? [media.currentSession]
            : [];
        const [selectedSessionId, setSelectedSessionId] = useState(null);
        const [smoothPct, setSmoothPct] = useState(0);
        const ref = useRef({ pos: 0, end: 0, playing: false, ts: 0 });
        const open = popup === "media";

        useEffect(() => {
          if (!sessions.length) {
            setSelectedSessionId(null);
            return;
          }

          const hasSelected = sessions.some(
            (s) => s.sessionId === selectedSessionId,
          );
          if (!hasSelected) {
            setSelectedSessionId(
              preferredSession?.sessionId ?? sessions[0].sessionId,
            );
          }
        }, [sessions, selectedSessionId, preferredSession?.sessionId]);

        useEffect(() => {
          if (!open || !preferredSession?.sessionId) return;
          setSelectedSessionId((prev) => prev ?? preferredSession.sessionId);
        }, [open, preferredSession?.sessionId]);

        const session =
          sessions.find((s) => s.sessionId === selectedSessionId) ??
          preferredSession ??
          sessions[0] ??
          null;

        function sourceName(s) {
          return (
            s?.appName ||
            s?.source ||
            s?.appId ||
            s?.sourceAppUserModelId ||
            "Unknown Source"
          );
        }

        useEffect(() => {
          if (!session) return;
          ref.current = {
            pos: session.position ?? 0,
            end: session.endTime ?? 0,
            playing: session.isPlaying ?? false,
            ts: performance.now(),
          };
        }, [session?.position, session?.sessionId, session?.isPlaying]);

        useEffect(() => {
          if (!open || !session?.isPlaying) return;
          const id = setInterval(() => {
            const r = ref.current;
            if (!r.playing || r.end <= 0) return;
            setSmoothPct(
              Math.min(
                100,
                ((r.pos + (performance.now() - r.ts) / 1000) / r.end) * 100,
              ),
            );
          }, 1000);
          return () => clearInterval(id);
        }, [open, session?.isPlaying]);

        const artUrl = useAlbumArt(
          session?.title,
          session?.artist,
          session?.albumTitle,
        );

        if (!preferredSession) return null;

        return (
          <div className="media-wrap" data-popup-root>
            <button
              className="media-btn"
              onClick={() => togglePopup("media")}
              title={`${preferredSession.title}${preferredSession.artist ? ` — ${preferredSession.artist}` : ""}`}
            >
              <i className="nf nf-fa-music" />
              <span className="media-title">{preferredSession.title}</span>
            </button>
            {open && (
              <div className="popup media-popup">
                <div className="media-popup-header">
                  {artUrl && (
                    <img
                      className="media-art"
                      src={artUrl}
                      alt=""
                      draggable={false}
                    />
                  )}
                  <div className="media-text">
                    <div className="media-track">
                      {session?.title ?? "No title"}
                    </div>
                    {session?.artist && (
                      <div className="media-artist">{session.artist}</div>
                    )}
                  </div>
                </div>
                <div className="prog-track">
                  <div
                    className="prog-fill"
                    style={{ width: `${smoothPct}%` }}
                  />
                </div>
                <div className="media-controls">
                  <button
                    className="ctrl-btn"
                    disabled={!session}
                    onClick={() =>
                      session &&
                      media.previous({ sessionId: session.sessionId })
                    }
                    title="Previous"
                  >
                    <i className="nf nf-md-skip_previous" />
                  </button>
                  <button
                    className="ctrl-btn play"
                    disabled={!session}
                    onClick={() =>
                      session &&
                      media.togglePlayPause({ sessionId: session.sessionId })
                    }
                    title={session?.isPlaying ? "Pause" : "Play"}
                  >
                    <i
                      className={`nf ${session?.isPlaying ? "nf-md-pause" : "nf-md-play"}`}
                    />
                  </button>
                  <button
                    className="ctrl-btn"
                    disabled={!session}
                    onClick={() =>
                      session && media.next({ sessionId: session.sessionId })
                    }
                    title="Next"
                  >
                    <i className="nf nf-md-skip_next" />
                  </button>
                </div>

                {sessions.length > 1 && (
                  <div className="media-sources">
                    {sessions.map((s) => {
                      const active = s.sessionId === session?.sessionId;
                      return (
                        <button
                          key={s.sessionId}
                          className={`media-source${active ? " active" : ""}`}
                          onClick={() => setSelectedSessionId(s.sessionId)}
                          title={sourceName(s)}
                        >
                          <div className="media-source-top">
                            <span className="media-source-name">
                              {s.title || sourceName(s)}
                            </span>
                            <span className="media-source-state">
                              {s.isPlaying ? "Playing" : "Paused"}
                            </span>
                          </div>
                          <div className="media-source-sub">
                            {sourceName(s)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      });

      const VolumeWidget = React.memo(function VolumeWidget({
        audio,
        popup,
        togglePopup,
      }) {
        const device = audio?.defaultPlaybackDevice ?? null;
        if (!audio || !device) return null;

        const vol = pct(device.volume ?? 0);
        const muted = !!(device.isMuted ?? device.muted);
        const open = popup === "volume";

        const applyVolume = (next) => {
          const clamped = Math.max(0, Math.min(100, Math.round(next)));
          if (device.deviceId) {
            audio.setVolume(clamped, { deviceId: device.deviceId });
          } else {
            audio.setVolume(clamped);
          }
        };

        const applyMute = (nextMuted) => {
          if (typeof audio.setMute !== "function") {
            if (nextMuted) applyVolume(0);
            else applyVolume(Math.max(vol, 30));
            return;
          }

          if (device.deviceId) {
            audio.setMute(nextMuted, { deviceId: device.deviceId });
          } else {
            audio.setMute(nextMuted);
          }
        };

        const icon =
          muted || vol === 0
            ? "nf-md-volume_mute"
            : vol < 55
              ? "nf-md-volume_medium"
              : "nf-md-volume_high";

        return (
          <div className="volume-wrap" data-popup-root>
            <button
              className="volume-btn"
              title={`Volume ${vol}%`}
              onClick={() => togglePopup("volume")}
            >
              <i className={`nf ${icon}`} />
            </button>

            {open && (
              <div className="popup volume-popup">
                <div className="volume-head">
                  <div className="volume-title">Volume</div>
                  <div className="volume-pct">{vol}%</div>
                </div>

                <div className="volume-controls">
                  <button
                    className="vol-step"
                    title="Volume down"
                    onClick={() => applyVolume(vol - 5)}
                  >
                    −
                  </button>

                  <input
                    className="vol-slider"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={vol}
                    onChange={(e) => applyVolume(Number(e.target.value))}
                    title="Set volume"
                  />

                  <button
                    className="vol-step"
                    title="Volume up"
                    onClick={() => applyVolume(vol + 5)}
                  >
                    +
                  </button>
                </div>

                <button
                  className={`vol-mute${muted ? " active" : ""}`}
                  title={muted ? "Unmute" : "Mute"}
                  onClick={() => applyMute(!muted)}
                >
                  <i
                    className={`nf ${muted ? "nf-md-volume_off" : "nf-md-volume_variant_off"}`}
                  />
                  <span>{muted ? "Unmute" : "Mute"}</span>
                </button>
              </div>
            )}
          </div>
        );
      });

      /* ── Stats bar ──────────────────────────────────────────────────── */
      const StatsWidget = React.memo(function StatsWidget({
        cpu,
        memory,
        battery,
        batteryStale,
        disk,
        host,
        network,
        popup,
        togglePopup,
      }) {
        const cpuPct = cpu ? Math.round(cpu.usage) : null;
        const memPct = memory ? Math.round(memory.usage) : null;
        const battPct = battery ? Math.round(battery.chargePercent ?? 0) : null;
        const battCharging = !!battery?.isCharging;
        const open = popup === "sysinfo";

        return (
          <div className="stats-wrap" data-popup-root>
            <div
              className="stats"
              onClick={() => togglePopup("sysinfo")}
              title="System info"
            >
              {cpuPct !== null && (
                <StatBar icon="nf-oct-cpu" pct={cpuPct} c={barColor(cpuPct)} />
              )}
              {memPct !== null && (
                <StatBar icon="nf-fae-chip" pct={memPct} c={barColor(memPct)} />
              )}
              {battPct !== null && (
                <StatBar
                  icon={batteryIcon(battPct, battCharging)}
                  pct={battPct}
                  c={batteryColor(battPct)}
                  charging={battCharging}
                  stale={batteryStale}
                  staticMode
                />
              )}
            </div>
            {open && (
              <div className="popup sysinfo-popup">
                <SysInfoPanel
                  cpu={cpu}
                  memory={memory}
                  battery={battery}
                  disk={disk}
                  host={host}
                  network={network}
                />
              </div>
            )}
          </div>
        );
      });

      function StatBar({ icon, pct, c, charging = false, staticMode = false, stale = false }) {
        if (staticMode) {
          return (
            <div className="stat stat-static" title={stale ? "Last known value — provider not responding" : undefined}>
              <div className="stat-row">
                <i className={`nf ${icon}${charging ? " charging" : ""}${stale ? " stale" : ""}`} />
                <span className={`stat-pct${stale ? " stale" : ""}`}>{stale ? "~" : ""}{pct}%</span>
              </div>
            </div>
          );
        }

        return (
          <div className="stat">
            <div className="stat-inner">
              <div className="stat-row">
                <i className={`nf ${icon}${charging ? " charging" : ""}`} />
                <span className="stat-pct">{pct}%</span>
              </div>
              <div className="stat-row">
                <i className={`nf ${icon}${charging ? " charging" : ""}`} />
                <div className="stat-track">
                  <div
                    className="stat-fill"
                    style={{ width: `${pct}%`, background: c }}
                  />
                </div>
              </div>
            </div>
          </div>
        );
      }

      /* ── System Info Panel ──────────────────────────────────────────── */
      function SysInfoPanel({ cpu, memory, battery, disk, host, network }) {
        const [tab, setTab] = useState("host");

        return (
          <div className="ss-shell">
            <div className="ss-nav">
              <SysTab
                icon="nf-md-monitor"
                label="Host"
                active={tab === "host"}
                onClick={() => setTab("host")}
              />
              <SysTab
                icon="nf-md-harddisk"
                label="Storage"
                active={tab === "storage"}
                onClick={() => setTab("storage")}
              />
              <SysTab
                icon="nf-oct-cpu"
                label="Perf"
                active={tab === "performance"}
                onClick={() => setTab("performance")}
              />
              <SysTab
                icon="nf-md-lan"
                label="Network"
                active={tab === "network"}
                onClick={() => setTab("network")}
              />
            </div>

            <div className="ss-body">
              {tab === "host" && <HostPanel host={host} battery={battery} />}
              {tab === "storage" && <StoragePanel disk={disk} />}
              {tab === "performance" && (
                <PerformancePanel cpu={cpu} memory={memory} />
              )}
              {tab === "network" && <NetworkPanel network={network} />}
            </div>
          </div>
        );
      }

      function SysTab({ icon, label, active, onClick }) {
        return (
          <button
            className={`ss-tab${active ? " active" : ""}`}
            onClick={onClick}
          >
            <i className={`nf ${icon}`} />
            <span>{label}</span>
          </button>
        );
      }

      function HostPanel({ host, battery }) {
        return (
          <div className="ss-stack">
            <div className="ss-panel-title">
              <i className="nf nf-md-monitor" />
              <span>Host</span>
            </div>

            {!host ? (
              <div className="ss-empty">Host information not available.</div>
            ) : (
              <>
                <div className="ss-card">
                  <div className="ss-row">
                    <span className="ss-key">OS</span>
                    <span className="ss-val">
                      {[host.osName, host.friendlyOsVersion]
                        .filter(Boolean)
                        .join(" - ") || "—"}
                    </span>
                  </div>
                  <div className="ss-row">
                    <span className="ss-key">Hostname</span>
                    <span className="ss-val">{host.hostname || "—"}</span>
                    {host.hostname && <CopyBtn text={host.hostname} />}
                  </div>
                  {host.arch && (
                    <div className="ss-row">
                      <span className="ss-key">Architecture</span>
                      <span className="ss-val">{host.arch}</span>
                    </div>
                  )}
                  <div className="ss-row">
                    <span className="ss-key">Booted</span>
                    <span className="ss-val">
                      {fmtDateTimeSmart(host.bootTime)}
                    </span>
                  </div>
                  <div className="ss-row">
                    <span className="ss-key">Up For</span>
                    <span className="ss-val">
                      {fmtUptimeSmart(host.uptime)}
                    </span>
                  </div>
                </div>

                {battery && <BatteryPanel battery={battery} />}
              </>
            )}
          </div>
        );
      }

      function BatteryPanel({ battery }) {
        const charge = pct(battery.chargePercent ?? 0);
        const until = battery.isCharging
          ? battery.timeTillFull
          : battery.timeTillEmpty;
        const untilLabel = until
          ? `~ ${fmtMsToHumanDuration(until)} ${battery.isCharging ? "until full" : "until empty"}`
          : "";

        return (
          <div className="ss-card">
            <div className="ss-subhead">
              <div className="ss-subtitle">Battery</div>
              <span className="ss-chip">{charge}%</span>
            </div>

            <div className="ss-row">
              <span className="ss-key">Status</span>
              <span className="ss-val">
                {battery.isCharging ? "Charging" : "Discharging"}
              </span>
            </div>
            {untilLabel && (
              <div className="ss-row">
                <span className="ss-key">Estimate</span>
                <span className="ss-val">{untilLabel}</span>
              </div>
            )}
            {battery.healthPercent != null && (
              <div className="ss-row">
                <span className="ss-key">Health</span>
                <span className="ss-val">{battery.healthPercent}%</span>
              </div>
            )}
            {battery.cycleCount != null && (
              <div className="ss-row">
                <span className="ss-key">Cycle Count</span>
                <span className="ss-val">{battery.cycleCount}</span>
              </div>
            )}

            <div className="ss-progress">
              <div
                className="ss-progress-fill"
                style={{
                  width: `${charge}%`,
                  background: batteryColor(charge),
                }}
              />
            </div>
          </div>
        );
      }

      function StoragePanel({ disk }) {
        const disks = (disk?.disks ?? [])
          .map((d) => {
            const total = d.totalSpace?.bytes ?? d.totalBytes ?? 0;
            const free = d.availableSpace?.bytes ?? d.freeBytes ?? 0;
            const used = total - free;
            return {
              key: `${d.name ?? "disk"}-${d.mountPoint ?? "?"}`,
              mount: d.mountPoint ?? d.name ?? "?",
              name: d.name ?? "Disk",
              type: d.driveType && d.driveType !== "Unknown" ? d.driveType : "",
              total,
              free,
              used,
              usage: total > 0 ? pct((used / total) * 100) : 0,
            };
          })
          .filter((d) => d.total > 0)
          .sort((a, b) => a.mount.localeCompare(b.mount));

        return (
          <div className="ss-stack">
            <div className="ss-panel-title">
              <i className="nf nf-md-harddisk" />
              <span>Storage</span>
            </div>

            {disks.length === 0 ? (
              <div className="ss-empty">No disk information available.</div>
            ) : (
              disks.map((d) => (
                <div key={d.key} className="ss-card">
                  <div className="ss-subhead">
                    <div className="ss-subtitle">
                      {d.name} ({d.mount})
                    </div>
                    {d.type && <span className="ss-chip">{d.type}</span>}
                  </div>

                  <div className="ss-row">
                    <span className="ss-key">Usage</span>
                    <span
                      className="ss-val"
                      style={{ color: barColor(d.usage) }}
                    >
                      {d.usage}%
                    </span>
                  </div>
                  <div className="ss-row">
                    <span className="ss-key">Free of Total</span>
                    <span className="ss-val">
                      {fmtBytes(d.free)} free of {fmtBytes(d.total)}
                    </span>
                  </div>

                  <div className="ss-progress">
                    <div
                      className="ss-progress-fill"
                      style={{
                        width: `${d.usage}%`,
                        background: barColor(d.usage),
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        );
      }

      function PerformancePanel({ cpu, memory }) {
        const memUsage = pct(memory?.usage ?? 0);
        const swapUsage =
          memory && memory.totalSwap > 0
            ? pct(
                ((memory.totalSwap - memory.freeSwap) / memory.totalSwap) * 100,
              )
            : 0;

        return (
          <div className="ss-stack">
            <div className="ss-panel-title">
              <i className="nf nf-oct-cpu" />
              <span>Performance</span>
            </div>

            {!memory ? (
              <div className="ss-empty">Memory information not available.</div>
            ) : (
              <div className="ss-card">
                <div className="ss-subtitle" style={{ marginBottom: "7px" }}>
                  Memory
                </div>
                <div className="ss-grid-2">
                  <div>
                    <div className="ss-label">Total</div>
                    <div className="ss-value">
                      {fmtBytes(memory.totalMemory)}
                    </div>
                  </div>
                  <div>
                    <div className="ss-label">Free</div>
                    <div className="ss-value">
                      {fmtBytes(
                        memory.freeMemory ??
                          memory.totalMemory - memory.usedMemory,
                      )}
                    </div>
                  </div>
                  <div>
                    <div className="ss-label">Used</div>
                    <div className="ss-value">
                      {fmtBytes(memory.usedMemory)}
                    </div>
                  </div>
                  <div>
                    <div className="ss-label">Usage</div>
                    <div
                      className="ss-value"
                      style={{ color: barColor(memUsage) }}
                    >
                      {memUsage}%
                    </div>
                  </div>
                </div>
                <div className="ss-progress">
                  <div
                    className="ss-progress-fill"
                    style={{
                      width: `${memUsage}%`,
                      background: barColor(memUsage),
                    }}
                  />
                </div>

                {memory.totalSwap > 0 && (
                  <>
                    <div className="ss-row" style={{ marginTop: "8px" }}>
                      <span className="ss-key">Swap</span>
                      <span
                        className="ss-val"
                        style={{ color: barColor(swapUsage) }}
                      >
                        {fmtBytes(memory.totalSwap - memory.freeSwap)} (
                        {swapUsage}%)
                      </span>
                    </div>
                    <div className="ss-progress">
                      <div
                        className="ss-progress-fill"
                        style={{
                          width: `${swapUsage}%`,
                          background: barColor(swapUsage),
                        }}
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {!cpu ? (
              <div className="ss-empty">CPU information not available.</div>
            ) : (
              <div className="ss-card">
                <div className="ss-subtitle" style={{ marginBottom: "7px" }}>
                  CPU{cpu.vendor ? ` - ${cpu.vendor}` : ""}
                </div>
                <div className="ss-grid-2">
                  <div>
                    <div className="ss-label">Usage</div>
                    <div
                      className="ss-value"
                      style={{ color: barColor(pct(cpu.usage)) }}
                    >
                      {pct(cpu.usage)}%
                    </div>
                  </div>
                  <div>
                    <div className="ss-label">Frequency</div>
                    <div className="ss-value">{fmtHzToGhz(cpu.frequency)}</div>
                  </div>
                  <div>
                    <div className="ss-label">Logical Cores</div>
                    <div className="ss-value">
                      {cpu.logicalCoreCount ?? "—"}
                    </div>
                  </div>
                  <div>
                    <div className="ss-label">Physical Cores</div>
                    <div className="ss-value">
                      {cpu.physicalCoreCount ?? "—"}
                    </div>
                  </div>
                </div>
                <div className="ss-progress">
                  <div
                    className="ss-progress-fill"
                    style={{
                      width: `${pct(cpu.usage)}%`,
                      background: barColor(pct(cpu.usage)),
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        );
      }

      function NetworkPanel({ network }) {
        const interfaces = network?.interfaces ?? [];
        const defaultIface =
          interfaces.find((i) => i.isDefault) ?? interfaces[0];
        const [activeIfaceName, setActiveIfaceName] = useState(
          defaultIface?.name || "",
        );

        useEffect(() => {
          if (!interfaces.length) {
            setActiveIfaceName("");
            return;
          }
          if (!interfaces.some((i) => i.name === activeIfaceName)) {
            setActiveIfaceName(
              (interfaces.find((i) => i.isDefault) ?? interfaces[0]).name,
            );
          }
        }, [interfaces, activeIfaceName]);

        const iface =
          interfaces.find((i) => i.name === activeIfaceName) ??
          defaultIface ??
          null;

        const rx = network?.traffic?.received;
        const tx = network?.traffic?.transmitted;
        const totalRx = network?.traffic?.totalReceived;
        const totalTx = network?.traffic?.totalTransmitted;

        function firstOrNull(v) {
          if (Array.isArray(v)) return v[0] || null;
          return v || null;
        }

        function listFromField(v) {
          if (!v) return [];
          return Array.isArray(v) ? v.filter(Boolean) : [v];
        }

        const ipv4List = listFromField(iface?.ipv4Addresses ?? iface?.ipv4);
        const ipv6List = listFromField(iface?.ipv6Addresses ?? iface?.ipv6);
        const dnsList = listFromField(iface?.dnsServers ?? iface?.dns);
        const mac = firstOrNull(iface?.macAddress ?? iface?.macAddr);

        return (
          <div className="ss-stack">
            <div className="ss-panel-title">
              <i className="nf nf-md-lan" />
              <span>Network</span>
            </div>

            {!interfaces.length ? (
              <div className="ss-empty">No network interfaces found.</div>
            ) : (
              <>
                {(rx || tx || totalRx || totalTx) && (
                  <div className="ss-card">
                    <div
                      className="ss-subtitle"
                      style={{ marginBottom: "7px" }}
                    >
                      Overall Traffic
                    </div>
                    <div className="ss-grid-2">
                      <div>
                        <div className="ss-label">Received</div>
                        <div className="ss-value">{fmtMeasure(rx)}</div>
                      </div>
                      <div>
                        <div className="ss-label">Transmit</div>
                        <div className="ss-value">{fmtMeasure(tx)}</div>
                      </div>
                      <div>
                        <div className="ss-label">Total Received</div>
                        <div className="ss-value">{fmtMeasure(totalRx)}</div>
                      </div>
                      <div>
                        <div className="ss-label">Total Transmit</div>
                        <div className="ss-value">{fmtMeasure(totalTx)}</div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="ss-card">
                  <div className="ss-section-head">Interface</div>
                  <select
                    className="ss-select"
                    value={activeIfaceName}
                    onChange={(e) => setActiveIfaceName(e.target.value)}
                  >
                    {interfaces.map((i) => (
                      <option key={i.name} value={i.name}>
                        {i.friendlyName || i.name}
                      </option>
                    ))}
                  </select>

                  {iface && (
                    <>
                      <div className="ss-subhead" style={{ marginTop: "8px" }}>
                        <div className="ss-subtitle">
                          {iface.friendlyName || iface.name} (
                          {iface.type || "unknown"})
                        </div>
                      </div>

                      {iface.description && (
                        <div className="ss-row">
                          <span className="ss-key">Description</span>
                          <span className="ss-val break">
                            {iface.description}
                          </span>
                        </div>
                      )}

                      <div className="ss-row">
                        <span className="ss-key">Receive Speed</span>
                        <span className="ss-val">
                          {fmtSpeed(iface.receiveSpeed)}
                        </span>
                      </div>
                      <div className="ss-row">
                        <span className="ss-key">Transmit Speed</span>
                        <span className="ss-val">
                          {fmtSpeed(iface.transmitSpeed)}
                        </span>
                      </div>

                      {mac && (
                        <div className="ss-row">
                          <span className="ss-key">MAC Address</span>
                          <span className="ss-val">{mac}</span>
                          <CopyBtn text={mac} />
                        </div>
                      )}

                      {ipv4List.map((ip, i) => (
                        <div className="ss-row" key={`v4-${i}-${ip}`}>
                          <span className="ss-key">
                            IPv4 {ipv4List.length > 1 ? i + 1 : ""}
                          </span>
                          <span className="ss-val">{ip}</span>
                          <CopyBtn text={ip} />
                        </div>
                      ))}

                      {ipv6List.map((ip, i) => (
                        <div className="ss-row" key={`v6-${i}-${ip}`}>
                          <span className="ss-key">
                            IPv6 {ipv6List.length > 1 ? i + 1 : ""}
                          </span>
                          <span className="ss-val break">{ip}</span>
                          <CopyBtn text={ip} />
                        </div>
                      ))}

                      {dnsList.map((ip, i) => (
                        <div className="ss-row" key={`dns-${i}-${ip}`}>
                          <span className="ss-key">
                            DNS {dnsList.length > 1 ? i + 1 : ""}
                          </span>
                          <span className="ss-val">{ip}</span>
                          <CopyBtn text={ip} />
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        );
      }

      /* ── WiFi ───────────────────────────────────────────────────────── */
      const WifiWidget = React.memo(function WifiWidget({ network }) {
        if (!network) return null;
        const iface = network.defaultInterface;
        const gw = network.defaultGateway;
        const ssid = gw?.ssid ?? null;
        const sig = gw?.signalStrength ?? 0;
        const type = iface?.type ?? "";

        let iconClass = "nf-md-wifi_strength_off_outline";
        if (type === "ethernet") iconClass = "nf-md-ethernet_cable";
        else if (type === "wifi") {
          if (sig >= 80) iconClass = "nf-md-wifi_strength_4";
          else if (sig >= 65) iconClass = "nf-md-wifi_strength_3";
          else if (sig >= 40) iconClass = "nf-md-wifi_strength_2";
          else if (sig >= 25) iconClass = "nf-md-wifi_strength_1";
          else iconClass = "nf-md-wifi_strength_outline";
        }

        async function openSettings() {
          try {
            await zebar.shellSpawn("explorer.exe", [
              "ms-settings:network-wifi",
            ]);
          } catch (_) {
            try {
              await zebar.shellExec("powershell", [
                "-Command",
                "Start-Process ms-settings:network-wifi",
              ]);
            } catch (_) {}
          }
        }

        return (
          <button
            className="wifi-btn"
            onClick={openSettings}
            title={ssid ?? type ?? "Network"}
          >
            <i className={`nf ${iconClass}`} />
            {ssid && <span>{ssid}</span>}
          </button>
        );
      });

      createRoot(document.getElementById("root")).render(<App />);