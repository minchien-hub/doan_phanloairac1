import { onAuthStateChanged, User } from 'firebase/auth';
import { get, onValue, push, ref, remove, set } from 'firebase/database';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { auth, db } from '../config/firebaseConfig';

export interface UserProfile {
  uid: string;
  email: string;
  username: string;
  position?: string;
  createdAt?: string;
}

export interface BinCompartment {
  fill_percent: number;
  distance_cm: number;
  status: 'NORMAL' | 'WARNING' | 'FULL';
  sensor_ok?: boolean;
}

export interface Lobby {
  id: string;
  name: string;
  building: string;
  location: string;
  status: 'ONLINE' | 'OFFLINE' | 'MAINTENANCE';
  isHardwareSync?: boolean;
  camera_url?: string;
  stream_url?: string;
  snapshot_url?: string;
  local_stream_url?: string;
  local_snapshot_url?: string;
  public_url?: string;
  camera_connected?: boolean;
  camera_updated_at?: string;
  is_door_open?: boolean;
  lastCleaned?: string;
  wifi_ssid?: string;
  threshold?: number;
  bins: Record<string, BinCompartment>;
}

interface SmartBinContextType {
  currentUser: User | null;
  userProfile: UserProfile | null;
  lobbies: Lobby[];
  selectedLobbyId: string;
  setSelectedLobbyId: (id: string) => void;
  selectedLobby: Lobby;
  thresholdLimit: number;
  setThresholdLimit: (val: number) => void;
  updateLobbyThreshold: (lobbyId: string, threshold: number) => Promise<void>;
  notifyEnabled: boolean;
  updateNotifyEnabled: (val: boolean) => Promise<void>;
  hasWarning: boolean;
  toggleDoor: (lobbyId: string, open: boolean) => Promise<void>;
  addLobby: (lobby: Omit<Lobby, 'id'>) => Promise<void>;
  deleteLobby: (lobbyId: string) => Promise<void>;
  resetLobby: (lobbyId: string) => Promise<void>;
  configureWifi: (lobbyId: string, ssid: string, pass: string) => Promise<void>;
  markLobbyCleaned: (lobbyId: string) => Promise<void>;
}

const DEFAULT_LOBBIES: Lobby[] = [
  {
    id: 'lobby_a',
    name: 'Sảnh tiếp đón',
    building: 'Nhà Văn hóa Thiếu nhi',
    location: 'Cổng chính - Khu vực tiếp đón',
    status: 'OFFLINE',
    isHardwareSync: true,
    camera_url: '',
    is_door_open: false,
    lastCleaned: 'Hôm nay, 13:00',
    threshold: 80,
    bins: {
      organic: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: false },
      recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: false },
      non_recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: false },
      hazardous: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: false },
    },
  },
  {
    id: 'lobby_b',
    name: 'Điểm tập kết phía Đông',
    building: 'Công viên trung tâm',
    location: 'Cổng phía Đông - Gần khu vui chơi',
    status: 'OFFLINE',
    camera_url: '',
    is_door_open: false,
    lastCleaned: 'Hôm nay, 15:25',
    threshold: 80,
    bins: {
      organic: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
      recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
      non_recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
      hazardous: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
    },
  },
  {
    id: 'lobby_c',
    name: 'Điểm sinh hoạt cộng đồng',
    building: 'Nhà Văn hóa Thiếu nhi',
    location: 'Sân sinh hoạt ngoài trời',
    status: 'OFFLINE',
    camera_url: '',
    is_door_open: false,
    lastCleaned: 'Hôm nay, 15:25',
    threshold: 80,
    bins: {
      organic: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
      recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
      non_recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
      hazardous: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
    },
  },
];

const SmartBinContext = createContext<SmartBinContextType | undefined>(undefined);

export function SmartBinProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [lobbies, setLobbies] = useState<Lobby[]>(DEFAULT_LOBBIES);
  const [selectedLobbyId, setSelectedLobbyId] = useState<string>('lobby_a');
  const [thresholdLimit, setThresholdLimit] = useState<number>(80);
  const [notifyEnabled, setNotifyEnabled] = useState<boolean>(true);

  // 1. Lắng nghe trạng thái đăng nhập Firebase Auth và tải profile từ Database
  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        try {
          const userDocRef = ref(db, `users/${user.uid}`);
          const snapshot = await get(userDocRef);
          if (snapshot.exists()) {
            const data = snapshot.val() as UserProfile;
            setUserProfile(data);
          } else {
            // Nếu tài khoản chưa có profile, tạo mới
            const newProf: UserProfile = {
              uid: user.uid,
              email: user.email || '',
              username: user.displayName || 'Nhân viên',
              position: 'Nhân viên thu gom',
              createdAt: new Date().toISOString(),
            };

            await set(userDocRef, newProf);
            setUserProfile(newProf);
          }
        } catch (e) {
          console.warn('Lỗi tải thông tin tài khoản:', e);
        }
      } else {
        setUserProfile(null);
      }
    });

    return () => unsubAuth();
  }, []);

  // 2. Lắng nghe cấu hình hệ thống từ Firebase
  useEffect(() => {
    const settingsRef = ref(db, 'smart_bin/settings');
    const unsubscribe = onValue(settingsRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        if (data.threshold !== undefined) setThresholdLimit(Number(data.threshold));
        if (data.notifyFullBin !== undefined) setNotifyEnabled(data.notifyFullBin);
      }
    });
    return () => unsubscribe();
  }, []);

  // 3. Lắng nghe dữ liệu phần cứng thật (Raspberry Pi / ESP32) từ smart_bin
  const lastHardwarePingRef = useRef<number>(0);
  const hardwareUpdatesCountRef = useRef<number>(0);
  const latestCameraRef = useRef<{
    camera_url: string;
    stream_url: string;
    snapshot_url: string;
    local_stream_url: string;
    local_snapshot_url: string;
    public_url: string;
    camera_connected?: boolean;
    camera_updated_at: string;
  } | null>(null);

  const resolveCameraFields = (data: any) => {
    if (!data || typeof data !== 'object') {
      return {
        camera_url: '',
        stream_url: '',
        snapshot_url: '',
        local_stream_url: '',
        local_snapshot_url: '',
        public_url: '',
        camera_connected: undefined,
        camera_updated_at: '',
      };
    }

    const basePublic = data.public_url ? String(data.public_url).replace(/\/+$/, '') : '';
    const streamUrl = String(
      data.stream_url ||
        (basePublic ? `${basePublic}/video_feed` : '') ||
        data.camera_url ||
        data.local_stream_url ||
        ''
    ).trim();

    const snapshotUrl = String(
      data.snapshot_url ||
        (basePublic ? `${basePublic}/snapshot` : '') ||
        data.local_snapshot_url ||
        ''
    ).trim();

    const primaryUrl = String(streamUrl || data.camera_url || basePublic || '').trim();

    return {
      camera_url: primaryUrl,
      stream_url: streamUrl || primaryUrl,
      snapshot_url: snapshotUrl,
      local_stream_url: String(data.local_stream_url || '').trim(),
      local_snapshot_url: String(data.local_snapshot_url || '').trim(),
      public_url: basePublic,
      camera_connected:
        data.connected !== undefined
          ? Boolean(data.connected)
          : data.camera_connected !== undefined
            ? Boolean(data.camera_connected)
            : undefined,
      camera_updated_at: String(
        data.updated_at || data.local_updated_at || data.camera_updated_at || ''
      ),
    };
  };

  useEffect(() => {
    const binsRef = ref(db, 'smart_bin/bins');
    const cameraRef = ref(db, 'smart_bin/camera');
    const controlRef = ref(db, 'smart_bin/control');
    const statusRef = ref(db, 'smart_bin/status');
    const heartbeatRef = ref(db, 'smart_bin/heartbeat');

    // Timer giám sát nhịp tim phần cứng (Watchdog):
    // Cứ mỗi 1 giây kiểm tra: Nếu quá 5 giây không có gói tin mới từ ESP32 -> xác định ĐÃ RÚT ĐIỆN / MẤT KẾT NỐI
    const watchdogInterval = setInterval(() => {
      const now = Date.now();
      const lastPing = lastHardwarePingRef.current;

      if (lastPing > 0 && now - lastPing > 5000) {
        setLobbies((prev) =>
          prev.map((lb) => {
            if (lb.isHardwareSync && lb.status !== 'OFFLINE') {
              return {
                ...lb,
                status: 'OFFLINE',
                bins: {
                  organic: { ...lb.bins.organic, sensor_ok: false },
                  recycle: { ...lb.bins.recycle, sensor_ok: false },
                  non_recycle: { ...lb.bins.non_recycle, sensor_ok: false },
                  hazardous: { ...lb.bins.hazardous, sensor_ok: false },
                },
              };
            }
            return lb;
          })
        );

        try {
          set(statusRef, 'OFFLINE');
          set(ref(db, 'smart_bin/lobbies/lobby_a/status'), 'OFFLINE');
        } catch (e) { }
      }
    }, 1000);

    const unsubBins = onValue(binsRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        hardwareUpdatesCountRef.current += 1;
        const count = hardwareUpdatesCountRef.current;

        // Ghi nhận thời điểm nhận gói tin
        lastHardwarePingRef.current = Date.now();

        // Nếu nhận được gói tin dữ liệu cảm biến thực
        setLobbies((prev) =>
          prev.map((lb) => {
            if (lb.isHardwareSync) {
              return {
                ...lb,
                status: 'ONLINE',
                bins: {
                  organic: { ...(data.organic || lb.bins.organic), sensor_ok: true },
                  recycle: { ...(data.recycle || lb.bins.recycle), sensor_ok: true },
                  non_recycle: { ...(data.non_recycle || lb.bins.non_recycle), sensor_ok: true },
                  hazardous: { ...(data.hazardous || lb.bins.hazardous), sensor_ok: true },
                },
              };
            }
            return lb;
          })
        );
      }
    });

    const unsubHeartbeat = onValue(heartbeatRef, (snapshot) => {
      if (snapshot.exists()) {
        lastHardwarePingRef.current = Date.now();
        setLobbies((prev) =>
          prev.map((lb) => {
            if (lb.isHardwareSync && lb.status !== 'ONLINE') {
              return {
                ...lb,
                status: 'ONLINE',
                bins: {
                  organic: { ...lb.bins.organic, sensor_ok: true },
                  recycle: { ...lb.bins.recycle, sensor_ok: true },
                  non_recycle: { ...lb.bins.non_recycle, sensor_ok: true },
                  hazardous: { ...lb.bins.hazardous, sensor_ok: true },
                },
              };
            }
            return lb;
          })
        );
      }
    });

    const unsubCamera = onValue(cameraRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        const resolved = resolveCameraFields(data);
        latestCameraRef.current = resolved;

        setLobbies((prev) =>
          prev.map((lb) => {
            if (lb.isHardwareSync || lb.id === 'lobby_a') {
              return {
                ...lb,
                camera_url: resolved.camera_url || lb.camera_url || '',
                stream_url: resolved.stream_url || lb.stream_url || '',
                snapshot_url: resolved.snapshot_url || lb.snapshot_url || '',
                local_stream_url: resolved.local_stream_url || lb.local_stream_url || '',
                local_snapshot_url: resolved.local_snapshot_url || lb.local_snapshot_url || '',
                public_url: resolved.public_url || lb.public_url || '',
                camera_connected: resolved.camera_connected,
                camera_updated_at: resolved.camera_updated_at || lb.camera_updated_at || '',
              };
            }
            return lb;
          })
        );
      } else {
        latestCameraRef.current = null;
      }
    });

    const unsubStatus = onValue(statusRef, (snapshot) => {
      if (snapshot.exists()) {
        const val = snapshot.val();
        const isOnline = val === 'ONLINE' || val === 'ON' || val === true;
        setLobbies((prev) =>
          prev.map((lb) =>
            lb.isHardwareSync
              ? {
                ...lb,
                status: isOnline ? 'ONLINE' : 'OFFLINE',
                bins: {
                  organic: { ...lb.bins.organic, sensor_ok: isOnline },
                  recycle: { ...lb.bins.recycle, sensor_ok: isOnline },
                  non_recycle: { ...lb.bins.non_recycle, sensor_ok: isOnline },
                  hazardous: { ...lb.bins.hazardous, sensor_ok: isOnline },
                },
              }
              : lb
          )
        );
      }
    });

    const unsubControl = onValue(controlRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        if (data.command) {
          setLobbies((prev) =>
            prev.map((lb) =>
              lb.isHardwareSync ? { ...lb, is_door_open: data.command === 'OPEN' } : lb
            )
          );
        }
      }
    });

    return () => {
      clearInterval(watchdogInterval);
      unsubBins();
      unsubHeartbeat();
      unsubCamera();
      unsubStatus();
      unsubControl();
    };
  }, []);

  // 4. Lắng nghe danh sách trạm sảnh từ Firebase (node: smart_bin/lobbies/)
  useEffect(() => {
    const lobbiesRef = ref(db, 'smart_bin/lobbies');
    const unsubLobbies = onValue(lobbiesRef, async (snapshot) => {
      if (snapshot.exists()) {
        const firebaseLobbiesObj = snapshot.val();
        const firebaseList: Lobby[] = Object.keys(firebaseLobbiesObj).map((key) => {
          const item = firebaseLobbiesObj[key];
          return {
            id: key,
            ...item,
            status: item.status || 'OFFLINE',
          };
        });

        // Nếu Firebase đang lưu ONLINE từ dữ liệu mẫu cũ, cập nhật về OFFLINE vì hiện chưa cắm điện trạm nào
        firebaseList.forEach((lb) => {
          if (lb.status === 'ONLINE' && !lb.isHardwareSync) {
            const lbStatusRef = ref(db, `smart_bin/lobbies/${lb.id}/status`);
            set(lbStatusRef, 'OFFLINE');
            lb.status = 'OFFLINE';
          }
          // Nếu trạm không có phần cứng đồng bộ thật, đặt lại bins về 0% và đồng bộ Firebase để tránh dữ liệu ảo
          if (!lb.isHardwareSync) {
            const hasWaste = lb.bins && Object.values(lb.bins).some((b) => (b.fill_percent || 0) > 0);
            if (hasWaste) {
              const cleanBins = {
                organic: { fill_percent: 0, distance_cm: 0, status: 'NORMAL' as const, sensor_ok: true },
                recycle: { fill_percent: 0, distance_cm: 0, status: 'NORMAL' as const, sensor_ok: true },
                non_recycle: { fill_percent: 0, distance_cm: 0, status: 'NORMAL' as const, sensor_ok: true },
                hazardous: { fill_percent: 0, distance_cm: 0, status: 'NORMAL' as const, sensor_ok: true },
              };
              lb.bins = cleanBins;
              const lbBinsRef = ref(db, `smart_bin/lobbies/${lb.id}/bins`);
              set(lbBinsRef, cleanBins);
            }
          }
        });

        setLobbies((prev) => {
          return firebaseList.map((st) => {
            const stCam = resolveCameraFields(st);
            if (st.isHardwareSync || st.id === 'lobby_a') {
              const prevHw =
                prev.find((p) => p.id === st.id) || prev.find((p) => p.isHardwareSync);
              const hwCam = latestCameraRef.current;
              const isHwOnline = prevHw?.status === 'ONLINE' && st.status === 'ONLINE';
              const mergedCameraUrl =
                hwCam?.camera_url || stCam.camera_url || prevHw?.camera_url || '';

              return {
                ...st,
                status: isHwOnline ? 'ONLINE' : 'OFFLINE',
                camera_url: mergedCameraUrl,
                stream_url: hwCam?.stream_url || stCam.stream_url || mergedCameraUrl,
                snapshot_url: hwCam?.snapshot_url || stCam.snapshot_url || '',
                local_stream_url: hwCam?.local_stream_url || stCam.local_stream_url || '',
                local_snapshot_url: hwCam?.local_snapshot_url || stCam.local_snapshot_url || '',
                public_url: hwCam?.public_url || stCam.public_url || '',
                camera_connected:
                  hwCam?.camera_connected !== undefined
                    ? hwCam.camera_connected
                    : stCam.camera_connected,
                camera_updated_at: hwCam?.camera_updated_at || stCam.camera_updated_at || '',
                is_door_open:
                  prevHw?.is_door_open !== undefined ? prevHw.is_door_open : st.is_door_open,
                bins: prevHw?.bins || st.bins,
              };
            }
            return {
              ...st,
              ...stCam,
              status: st.status === 'ONLINE' ? 'ONLINE' : 'OFFLINE',
            };
          });
        });
      } else {
        // Tự động khởi tạo danh sách trạm mẫu lên Firebase nếu chưa có
        const initialMap: Record<string, Lobby> = {};
        DEFAULT_LOBBIES.forEach((lb) => {
          initialMap[lb.id] = lb;
        });
        await set(lobbiesRef, initialMap);
        setLobbies(DEFAULT_LOBBIES);
      }
    });

    return () => unsubLobbies();
  }, []);

  const hasWarning = lobbies.some((lb) => {
    // Chỉ cảnh báo khi trạm có phần cứng thực tế (isHardwareSync) có rác đầy
    if (!lb.isHardwareSync) return false;
    const limit = lb.threshold !== undefined ? lb.threshold : thresholdLimit;
    return lb.bins && Object.values(lb.bins).some((b) => (b.fill_percent || 0) >= limit && (b.fill_percent || 0) > 0);
  });

  const alertedBinsRef = useRef<Set<string>>(new Set());

  // Tự động đẩy thông báo rác đầy lên Firebase khi có ngăn đạt/vượt ngưỡng để đến thu gom
  useEffect(() => {
    if (!notifyEnabled) return;

    const compNames: Record<string, string> = {
      organic: 'Hữu cơ',
      recycle: 'Tái chế',
      non_recycle: 'Vô cơ',
      hazardous: 'Nguy hại',
    };

    lobbies.forEach((lb) => {
      // Chỉ cảnh báo khi trạm có kết nối phần cứng thực tế (isHardwareSync)
      if (!lb.isHardwareSync) return;

      const limit = lb.threshold !== undefined ? lb.threshold : thresholdLimit;
      if (!lb.bins) return;

      Object.entries(lb.bins).forEach(([compKey, compData]) => {
        const pct = Math.min(Math.max(Number(compData.fill_percent) || 0, 0), 100);
        const alertKey = `${lb.id}_${compKey}`;

        // Cảnh báo khi cảm biến đo được mức rác thật vượt ngưỡng
        if (pct >= limit && pct > 0) {
          if (!alertedBinsRef.current.has(alertKey)) {
            alertedBinsRef.current.add(alertKey);
            const compName = compNames[compKey] || compKey;
            const timeNow = new Date().toLocaleTimeString('vi-VN', {
              hour: '2-digit',
              minute: '2-digit',
            });
            const dateNow = new Date().toISOString().split('T')[0];

            const notifRef = ref(db, 'smart_bin/notifications');
            push(notifRef, {
              lobbyId: lb.id,
              lobbyName: lb.name,
              building: lb.building,
              location: lb.location,
              title: `Cảnh báo rác đầy (${lb.name})`,
              desc: `Ngăn ${compName} đã đạt ${pct}% (vượt ngưỡng ${limit}%). Cần điều phối nhân viên đến thu gom!`,
              date: dateNow,
              time: timeNow,
              color: '#d32f2f',
              icon: 'warning-outline',
              type: 'FULL_ALERT',
              binKey: compKey,
              percent: pct,
              threshold: limit,
              timestamp: Date.now(),
            }).catch((err) => console.warn('Lỗi gửi thông báo đầy:', err));
          }
        } else {
          // Khi mức rác giảm xuống dưới ngưỡng (sau khi nhân viên đã thu gom), giải phóng để có thể cảnh báo tiếp
          alertedBinsRef.current.delete(alertKey);
        }
      });
    });
  }, [lobbies, notifyEnabled, thresholdLimit]);

  // Dọn dẹp các thông báo rác đầy giả lập từ dữ liệu mẫu cũ khi thiết bị chưa cắm điện
  useEffect(() => {
    const notifRef = ref(db, 'smart_bin/notifications');
    get(notifRef)
      .then((snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.val();
          Object.keys(data).forEach((key) => {
            const item = data[key];
            if (
              item.title?.includes('Sảnh Khu Thương Mại') ||
              item.title?.includes('Sảnh Tòa C') ||
              item.title?.includes('Sảnh Tòa B')
            ) {
              remove(ref(db, `smart_bin/notifications/${key}`));
            }
          });
        }
      })
      .catch(() => { });
  }, []);

  const updateLobbyThreshold = async (lobbyId: string, threshold: number) => {
    setLobbies((prev) =>
      prev.map((l) => (l.id === lobbyId ? { ...l, threshold } : l))
    );

    const target = lobbies.find((l) => l.id === lobbyId);
    if (target?.isHardwareSync) {
      const settingsThresholdRef = ref(db, 'smart_bin/settings/threshold');
      await set(settingsThresholdRef, threshold);
      setThresholdLimit(threshold);
    }

    const lobbyThresholdRef = ref(db, `smart_bin/lobbies/${lobbyId}/threshold`);
    await set(lobbyThresholdRef, threshold);
  };

  const toggleDoor = async (lobbyId: string, open: boolean) => {
    const cmd = open ? 'OPEN' : 'CLOSE';
    const target = lobbies.find((l) => l.id === lobbyId);

    setLobbies((prev) =>
      prev.map((l) => (l.id === lobbyId ? { ...l, is_door_open: open } : l))
    );

    if (target?.isHardwareSync) {
      const controlRef = ref(db, 'smart_bin/control');
      await set(controlRef, { command: cmd, timestamp: Date.now() });
    }
    const lobbyRef = ref(db, `smart_bin/lobbies/${lobbyId}/is_door_open`);
    await set(lobbyRef, open);
  };

  const addLobby = async (newLobbyData: Omit<Lobby, 'id'>) => {
    const id = `lobby_${Date.now()}`;
    const newLobby: Lobby = { ...newLobbyData, id };

    setLobbies((prev) => [...prev, newLobby]);

    const lobbyRef = ref(db, `smart_bin/lobbies/${id}`);
    await set(lobbyRef, newLobby);
  };

  const deleteLobby = async (lobbyId: string) => {
    setLobbies((prev) => {
      const updated = prev.filter((l) => l.id !== lobbyId);
      if (selectedLobbyId === lobbyId && updated.length > 0) {
        setSelectedLobbyId(updated[0].id);
      }
      return updated;
    });

    try {
      const lobbyRef = ref(db, `smart_bin/lobbies/${lobbyId}`);
      await remove(lobbyRef);
    } catch (e) {
      console.warn('Lỗi xóa trạm trên Firebase:', e);
    }
  };

  const resetLobby = async (lobbyId: string) => {
    const timeNow = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const resetBins: Record<string, BinCompartment> = {
      organic: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
      recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
      non_recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
      hazardous: { fill_percent: 0, distance_cm: 50, status: 'NORMAL', sensor_ok: true },
    };

    setLobbies((prev) =>
      prev.map((l) => {
        if (l.id === lobbyId) {
          return {
            ...l,
            is_door_open: false,
            status: 'ONLINE',
            lastCleaned: `Reset lúc ${timeNow}`,
            bins: resetBins,
          };
        }
        return l;
      })
    );

    const target = lobbies.find((l) => l.id === lobbyId);
    if (target?.isHardwareSync) {
      const controlRef = ref(db, 'smart_bin/control');
      await set(controlRef, { command: 'CLOSE', timestamp: Date.now() });
      const binsRef = ref(db, 'smart_bin/bins');
      await set(binsRef, resetBins);
    }

    const lobbyBinsRef = ref(db, `smart_bin/lobbies/${lobbyId}/bins`);
    await set(lobbyBinsRef, resetBins);
    const lobbyDoorRef = ref(db, `smart_bin/lobbies/${lobbyId}/is_door_open`);
    await set(lobbyDoorRef, false);
    const lobbyCleanRef = ref(db, `smart_bin/lobbies/${lobbyId}/lastCleaned`);
    await set(lobbyCleanRef, `Reset lúc ${timeNow}`);
  };

  const configureWifi = async (lobbyId: string, ssid: string, pass: string) => {
    setLobbies((prev) =>
      prev.map((l) => (l.id === lobbyId ? { ...l, wifi_ssid: ssid } : l))
    );

    const target = lobbies.find((l) => l.id === lobbyId);
    if (target?.isHardwareSync) {
      const wifiRef = ref(db, 'smart_bin/wifi');
      await set(wifiRef, { ssid, password: pass, timestamp: Date.now() });
    }

    const lobbyWifiRef = ref(db, `smart_bin/lobbies/${lobbyId}/wifi_ssid`);
    await set(lobbyWifiRef, ssid);
  };

  const markLobbyCleaned = async (lobbyId: string) => {
    const timeNow = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const cleanStr = `Hôm nay, ${timeNow}`;
    const cleanBins = {
      organic: { fill_percent: 0, distance_cm: 50, status: 'NORMAL' as const, sensor_ok: true },
      recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL' as const, sensor_ok: true },
      non_recycle: { fill_percent: 0, distance_cm: 50, status: 'NORMAL' as const, sensor_ok: true },
      hazardous: { fill_percent: 0, distance_cm: 50, status: 'NORMAL' as const, sensor_ok: true },
    };

    setLobbies((prev) =>
      prev.map((l) => {
        if (l.id === lobbyId) {
          return {
            ...l,
            lastCleaned: cleanStr,
            bins: cleanBins,
          };
        }
        return l;
      })
    );

    const target = lobbies.find((l) => l.id === lobbyId);

    // Đồng bộ lên Firebase smart_bin/lobbies/{lobbyId}
    const lobbyCleanRef = ref(db, `smart_bin/lobbies/${lobbyId}/lastCleaned`);
    await set(lobbyCleanRef, cleanStr);
    const lobbyBinsRef = ref(db, `smart_bin/lobbies/${lobbyId}/bins`);
    await set(lobbyBinsRef, cleanBins);

    if (target?.isHardwareSync) {
      const binsRef = ref(db, 'smart_bin/bins');
      await set(binsRef, cleanBins);
    }

    // Đồng bộ lịch sử thu gom (smart_bin/history)
    const historyRef = ref(db, 'smart_bin/history');
    await push(historyRef, {
      lobbyId,
      lobbyName: target?.name || lobbyId,
      building: target?.building || '',
      location: target?.location || '',
      date: new Date().toISOString().split('T')[0],
      time: timeNow,
      timestamp: Date.now(),
      collector: userProfile?.username || auth.currentUser?.email || 'Nhân viên thu gom',
      status: 'COMPLETED',
    });
  };

  const updateNotifyEnabled = async (val: boolean) => {
    setNotifyEnabled(val);
    try {
      const notifyRef = ref(db, 'smart_bin/settings/notifyFullBin');
      await set(notifyRef, val);
    } catch (e) {
      console.warn('Lỗi lưu cấu hình thông báo:', e);
    }
  };

  const selectedLobby =
    lobbies.find((l) => l.id === selectedLobbyId) || lobbies[0] || DEFAULT_LOBBIES[0];

  return (
    <SmartBinContext.Provider
      value={{
        currentUser,
        userProfile,
        lobbies,
        selectedLobbyId,
        setSelectedLobbyId,
        selectedLobby,
        thresholdLimit,
        setThresholdLimit,
        updateLobbyThreshold,
        notifyEnabled,
        updateNotifyEnabled,
        hasWarning,
        toggleDoor,
        addLobby,
        deleteLobby,
        resetLobby,
        configureWifi,
        markLobbyCleaned,
      }}
    >
      {children}
    </SmartBinContext.Provider>
  );
}

export function useSmartBin() {
  const context = useContext(SmartBinContext);
  if (!context) {
    throw new Error('useSmartBin must be used within a SmartBinProvider');
  }
  return context;
}
