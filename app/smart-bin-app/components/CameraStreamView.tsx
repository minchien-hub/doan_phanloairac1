import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';

interface CameraStreamViewProps {
  streamUrl?: string;
  snapshotUrl?: string;
  localStreamUrl?: string;
  localSnapshotUrl?: string;
  connected?: boolean;
}

export default function CameraStreamView({
  streamUrl,
  snapshotUrl,
  localStreamUrl,
  localSnapshotUrl,
  connected,
}: CameraStreamViewProps) {
  const [reloadTick, setReloadTick] = useState(0);
  const [status, setStatus] = useState<'loading' | 'playing' | 'error'>('loading');

  const primaryStream = (streamUrl || localStreamUrl || '').trim();
  const resolvedSnapshot = (snapshotUrl || localSnapshotUrl || '').trim();
  const hasAnyUrl = Boolean(primaryStream || resolvedSnapshot);

  // Mỗi khi link camera từ Firebase thay đổi, tự động reset trạng thái và tải lại
  useEffect(() => {
    if (hasAnyUrl) {
      setStatus('loading');
      setReloadTick((prev) => prev + 1);
    } else {
      setStatus('error');
    }
  }, [primaryStream, resolvedSnapshot, localStreamUrl, localSnapshotUrl, connected, hasAnyUrl]);

  const htmlContent = useMemo(() => {
    const config = JSON.stringify({
      primaryStream,
      snapshotUrl: resolvedSnapshot,
      localStreamUrl: (localStreamUrl || '').trim(),
      localSnapshotUrl: (localSnapshotUrl || '').trim(),
      tick: reloadTick,
    });

    return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body {
        width: 100%;
        height: 100%;
        background-color: #121214;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      #cam {
        width: 100%;
        height: 100%;
        object-fit: contain;
        display: block;
        background-color: #121214;
      }
    </style>
  </head>
  <body>
    <img id="cam" alt="Camera" />
    <script>
      (function () {
        var cfg = ${config};
        var img = document.getElementById('cam');
        var reportedPlaying = false;
        var fallbackTimer = null;
        var snapTimer = null;
        var snapErrors = 0;
        var inSnapshotMode = false;
        var activeSnapUrl = cfg.snapshotUrl || cfg.localSnapshotUrl || '';

        function post(type, extra) {
          try {
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({ type: type }, extra || {})));
            }
          } catch (e) {}
        }

        function markPlaying() {
          if (!reportedPlaying) {
            reportedPlaying = true;
            if (fallbackTimer) {
              clearTimeout(fallbackTimer);
              fallbackTimer = null;
            }
            post('playing');
          }
        }

        function startSnapshotLoop(snapUrl) {
          if (!snapUrl) {
            tryLocalStream();
            return;
          }
          inSnapshotMode = true;
          activeSnapUrl = snapUrl;
          snapErrors = 0;

          function loadNextFrame() {
            var sep = activeSnapUrl.indexOf('?') >= 0 ? '&' : '?';
            img.src = activeSnapUrl + sep + 't=' + Date.now();
          }

          img.onload = function () {
            snapErrors = 0;
            markPlaying();
            snapTimer = setTimeout(loadNextFrame, 350);
          };

          img.onerror = function () {
            snapErrors += 1;
            if (snapErrors >= 4) {
              if (activeSnapUrl !== cfg.localSnapshotUrl && cfg.localSnapshotUrl) {
                activeSnapUrl = cfg.localSnapshotUrl;
                snapErrors = 0;
                loadNextFrame();
                return;
              }
              post('error');
              return;
            }
            snapTimer = setTimeout(loadNextFrame, 800);
          };

          loadNextFrame();
        }

        function tryLocalStream() {
          if (cfg.localStreamUrl && cfg.localStreamUrl !== cfg.primaryStream) {
            img.onload = function () {
              markPlaying();
            };
            img.onerror = function () {
              if (cfg.localSnapshotUrl) {
                startSnapshotLoop(cfg.localSnapshotUrl);
              } else {
                post('error');
              }
            };
            img.src = cfg.localStreamUrl;
          } else {
            post('error');
          }
        }

        function startPrimaryStream() {
          if (!cfg.primaryStream) {
            if (cfg.snapshotUrl) {
              startSnapshotLoop(cfg.snapshotUrl);
            } else {
              post('error');
            }
            return;
          }

          img.onload = function () {
            markPlaying();
          };

          img.onerror = function () {
            if (inSnapshotMode) return;
            if (fallbackTimer) {
              clearTimeout(fallbackTimer);
              fallbackTimer = null;
            }
            if (cfg.snapshotUrl) {
              startSnapshotLoop(cfg.snapshotUrl);
            } else {
              tryLocalStream();
            }
          };

          // Kiểm tra kích thước ảnh định kỳ vì một số WebView không bắn onload ngay khi nhận MJPEG frame đầu tiên
          var sizePoll = setInterval(function () {
            if (reportedPlaying) {
              clearInterval(sizePoll);
              return;
            }
            if (img.complete && img.naturalWidth > 0) {
              clearInterval(sizePoll);
              markPlaying();
            }
          }, 300);

          // Nếu sau 7 giây luồng MJPEG vẫn chưa lên hình -> tự chuyển sang chế độ ảnh liên tục (snapshot)
          fallbackTimer = setTimeout(function () {
            clearInterval(sizePoll);
            if (!reportedPlaying) {
              if (cfg.snapshotUrl) {
                startSnapshotLoop(cfg.snapshotUrl);
              } else {
                tryLocalStream();
              }
            }
          }, 7000);

          img.src = cfg.primaryStream;
        }

        startPrimaryStream();
      })();
    </script>
  </body>
</html>`;
  }, [primaryStream, resolvedSnapshot, localStreamUrl, localSnapshotUrl, reloadTick]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data);
      if (payload.type === 'playing') {
        setStatus('playing');
      } else if (payload.type === 'error') {
        setStatus('error');
      }
    } catch {
      // ignore invalid message
    }
  };

  const handleManualReload = () => {
    setStatus('loading');
    setReloadTick((prev) => prev + 1);
  };

  if (!hasAnyUrl) {
    return (
      <View style={styles.container}>
        <View style={styles.liveBadge}>
          <View style={[styles.liveDot, { backgroundColor: '#888' }]} />
          <Text style={[styles.liveText, { color: '#aaa' }]}>CHƯA KẾT NỐI</Text>
        </View>
        <View style={styles.centerMessage}>
          <Ionicons name="cloud-offline-outline" size={40} color="#888" />
          <Text style={styles.emptyTitle}>Chưa có tín hiệu camera</Text>
          <Text style={styles.emptySub}>
            Vui lòng kiểm tra lại kết nối mạng hoặc nguồn điện camera.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Badge trạng thái trực tiếp */}
      <View
        style={[
          styles.liveBadge,
          status === 'playing' && styles.liveBadgeActive,
        ]}
      >
        <View
          style={[
            styles.liveDot,
            {
              backgroundColor:
                status === 'playing'
                  ? '#ff5252'
                  : status === 'loading'
                    ? '#ffb74d'
                    : '#9e9e9e',
            },
          ]}
        />
        <Text
          style={[
            styles.liveText,
            {
              color:
                status === 'playing'
                  ? '#ff5252'
                  : status === 'loading'
                    ? '#ffe0b2'
                    : '#ccc',
            },
          ]}
        >
          {status === 'playing'
            ? 'TRỰC TIẾP'
            : status === 'loading'
              ? 'ĐANG TẢI'
              : 'MẤT TÍN HIỆU'}
        </Text>
      </View>

      {/* Nút tải lại camera */}
      <TouchableOpacity
        style={styles.reloadIconBtn}
        onPress={handleManualReload}
        activeOpacity={0.7}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name="refresh" size={16} color="#fff" />
      </TouchableOpacity>

      {Platform.OS === 'web' ? (
        <View style={styles.webImageWrapper}>
          {/* @ts-ignore web-only img element */}
          <img
            key={`${primaryStream}-${reloadTick}`}
            src={primaryStream || resolvedSnapshot}
            alt="Camera trực tiếp"
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            onLoad={() => setStatus('playing')}
            onError={() => setStatus('error')}
          />
        </View>
      ) : (
        <WebView
          key={`${primaryStream}-${reloadTick}`}
          source={{ html: htmlContent, baseUrl: primaryStream || undefined }}
          containerStyle={styles.webviewContainer}
          style={styles.webview}
          originWhitelist={['*']}
          mixedContentMode="compatibility"
          javaScriptEnabled={true}
          domStorageEnabled={true}
          cacheEnabled={false}
          scrollEnabled={false}
          allowsInlineMediaPlayback={true}
          mediaPlaybackRequiresUserAction={false}
          onMessage={handleMessage}
          onError={() => setStatus('error')}
          onHttpError={() => setStatus('error')}
        />
      )}

      {/* Overlay đang kết nối */}
      {status === 'loading' && (
        <View style={styles.overlayCenter} pointerEvents="none">
          <ActivityIndicator size="small" color="#fff" />
          <Text style={styles.loadingLabel}>Đang kết nối camera...</Text>
        </View>
      )}

      {/* Overlay khi không kết nối được */}
      {status === 'error' && (
        <View style={styles.overlayError}>
          <Ionicons name="cloud-offline-outline" size={38} color="#888" />
          <Text style={styles.emptyTitle}>Không thể kết nối camera</Text>
          <Text style={styles.emptySub}>
            Vui lòng kiểm tra lại kết nối mạng hoặc nguồn điện camera.
          </Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={handleManualReload}
            activeOpacity={0.8}
          >
            <Ionicons name="refresh" size={14} color="#fff" style={{ marginRight: 5 }} />
            <Text style={styles.retryBtnText}>Thử lại</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: '100%',
    backgroundColor: '#121214',
    position: 'relative',
    overflow: 'hidden',
  },
  webviewContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#121214',
  },
  webview: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#121214',
    opacity: 0.99,
  },
  webImageWrapper: {
    width: '100%',
    height: '100%',
    backgroundColor: '#121214',
  },
  liveBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    zIndex: 20,
  },
  liveBadgeActive: {
    backgroundColor: 'rgba(211,47,47,0.35)',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  liveText: {
    fontSize: 10,
    fontWeight: 'bold',
  },
  reloadIconBtn: {
    position: 'absolute',
    top: 8,
    right: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  centerMessage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  overlayCenter: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(18,18,20,0.75)',
    zIndex: 10,
    gap: 8,
  },
  loadingLabel: {
    color: '#ddd',
    fontSize: 12,
  },
  overlayError: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#121214',
    padding: 20,
    zIndex: 15,
  },
  emptyTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#fff',
    marginTop: 10,
  },
  emptySub: {
    fontSize: 11,
    color: '#aaa',
    marginTop: 4,
    textAlign: 'center',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1b5e20',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    marginTop: 12,
  },
  retryBtnText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
});
