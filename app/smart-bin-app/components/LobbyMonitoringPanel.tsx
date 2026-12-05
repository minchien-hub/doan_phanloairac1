import { Ionicons } from '@expo/vector-icons';
import { ComponentProps, useEffect, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Lobby, useSmartBin } from '../constants/ApartmentContext';

const BIN_META: Record<string, { name: string; color: string; icon: ComponentProps<typeof Ionicons>['name'] }> = {
  organic: { name: 'Ngăn Hữu cơ', color: '#2e7d32', icon: 'leaf-outline' },
  recycle: { name: 'Ngăn Tái chế', color: '#0288d1', icon: 'reload-outline' },
  non_recycle: { name: 'Ngăn Vô cơ', color: '#555', icon: 'trash-outline' },
  hazardous: { name: 'Ngăn Nguy hại', color: '#d32f2f', icon: 'warning-outline' },
};

export default function LobbyMonitoringPanel({ lobby }: { lobby: Lobby }) {
  const { toggleDoor, thresholdLimit, updateLobbyThreshold, markLobbyCleaned } = useSmartBin();
  const [cameraError, setCameraError] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const threshold = lobby.threshold ?? thresholdLimit;
  const dataIsStale = !!lobby.isHardwareSync && (!lobby.lastDataAt || now - lobby.lastDataAt > 5 * 60 * 1000);
  const connectionState = lobby.status !== 'ONLINE' ? 'OFFLINE' : dataIsStale ? 'STALE' : 'ONLINE';
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const recordCollection = () => {
    Alert.alert(
      'Xác nhận thu gom',
      `Ghi nhận đã thu gom rác tại ${lobby.name}?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Đã thu gom',
          onPress: () => {
            void markLobbyCleaned(lobby.id).then(
              () => Alert.alert('Đã ghi nhận', 'Lịch sử thu gom đã được cập nhật.'),
              (error) => Alert.alert('Không thể ghi nhận', error?.message || 'Vui lòng thử lại.')
            );
          },
        },
      ]
    );
  };
  const handleToggleDoor = async (open: boolean) => {
    try { await toggleDoor(lobby.id, open); }
    catch (error: any) { Alert.alert('Lỗi', `Không thể gửi lệnh điều khiển servo: ${error.message}`); }
  };
  const changeThreshold = async (delta: number) => {
    const nextThreshold = Math.min(100, Math.max(10, threshold + delta));
    if (nextThreshold === threshold) return;
    try {
      await updateLobbyThreshold(lobby.id, nextThreshold);
    } catch (error: any) {
      Alert.alert('Không thể lưu ngưỡng', error?.message || 'Vui lòng thử lại.');
    }
  };
  const sensors = Object.entries(lobby.bins || {}).map(([key, data]) => ({
    key, ...BIN_META[key] || { name: key, color: '#4caf50', icon: 'trash-outline' as const }, ...data,
  }));
  const bins = Object.entries(lobby.bins || {}).map(([key, data]) => ({
    key,
    ...BIN_META[key] || { name: key, color: '#4caf50', icon: 'trash-outline' as const },
    fill: Math.min(100, Math.max(0, Number(data.fill_percent) || 0)),
  }));
  const highestFill = Math.max(0, ...bins.map((bin) => bin.fill));
  const binsToClean = bins.filter((bin) => bin.fill >= threshold).length;
  const toggleSection = (section: string) => setExpandedSections((current) => ({
    ...current,
    [section]: !current[section],
  }));

  return (
    <View style={styles.wrapper}>
      <View style={styles.headingRow}>
        <View style={styles.headingIcon}><Ionicons name="hardware-chip-outline" size={19} color="#fff" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>Bảng điều khiển</Text>
          <Text style={styles.subheading}>{lobby.name} · {lobby.location}</Text>
        </View>
        <View style={[styles.onlineBadge, connectionState !== 'ONLINE' && styles.offlineBadge, connectionState === 'STALE' && styles.staleBadge]}>
          <View style={[styles.dot, connectionState !== 'ONLINE' && styles.offlineDot, connectionState === 'STALE' && styles.staleDot]} />
          <Text style={[styles.onlineText, connectionState !== 'ONLINE' && styles.offlineText, connectionState === 'STALE' && styles.staleText]}>
            {connectionState === 'ONLINE' ? 'ĐANG KẾT NỐI' : connectionState === 'STALE' ? 'DỮ LIỆU ĐÃ CŨ' : 'MẤT KẾT NỐI'}
          </Text>
        </View>
      </View>
      <View style={styles.lastDataRow}>
        <Ionicons name="time-outline" size={13} color="#748174" />
        <Text style={styles.lastDataText}>
          {lobby.lastDataAt
            ? `Dữ liệu cập nhật lúc ${new Date(lobby.lastDataAt).toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
            : 'Chưa nhận dữ liệu từ thiết bị'}
        </Text>
      </View>

      <View style={styles.thresholdCard}>
        <View style={styles.thresholdCopy}>
          <Text style={styles.thresholdTitle}>Ngưỡng đầy rác</Text>
          <Text style={styles.thresholdDescription}>Cảnh báo khi thùng đạt mức này</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Giảm ngưỡng 5 phần trăm" onPress={() => changeThreshold(-5)} style={styles.thresholdButton}>
          <Ionicons name="remove" size={20} color="#1b5e20" />
        </TouchableOpacity>
        <Text style={styles.thresholdValue}>{threshold}%</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Tăng ngưỡng 5 phần trăm" onPress={() => changeThreshold(5)} style={styles.thresholdButton}>
          <Ionicons name="add" size={20} color="#1b5e20" />
        </TouchableOpacity>
      </View>

      <View style={styles.overviewCard}>
        <View style={styles.overviewTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.overviewTitle}>Tổng quan thùng rác</Text>
            <Text style={styles.overviewSubtitle}>Mức đầy hiện tại tại điểm tập kết</Text>
          </View>
          <View style={[styles.overviewStatus, binsToClean > 0 ? styles.overviewStatusWarn : styles.overviewStatusOk]}>
            <Text style={[styles.overviewStatusText, { color: binsToClean > 0 ? '#c62828' : '#1b5e20' }]}>{binsToClean > 0 ? 'Cần dọn' : 'Ổn định'}</Text>
          </View>
        </View>
        <View style={styles.overviewStats}>
          <View style={styles.overviewStat}>
            <Text style={[styles.overviewValue, binsToClean > 0 && { color: '#d32f2f' }]}>{binsToClean}/{bins.length}</Text>
            <Text style={styles.overviewLabel}>Ngăn cần dọn</Text>
          </View>
          <View style={styles.overviewDivider} />
          <View style={styles.overviewStat}>
            <Text style={styles.overviewValue}>{highestFill}%</Text>
            <Text style={styles.overviewLabel}>Mức đầy cao nhất</Text>
          </View>
        </View>
        <View style={styles.overviewBinList}>
          {bins.map((bin) => {
            const isFull = bin.fill >= threshold;
            return (
              <View key={bin.key} style={styles.overviewBin}>
                <View style={styles.overviewBinLabelRow}>
                  <View style={styles.overviewBinNameWrap}>
                    <Ionicons name={bin.icon} size={15} color={bin.color} />
                    <Text style={styles.overviewBinName}>{bin.name.replace('Ngăn ', '')}</Text>
                  </View>
                  <Text style={[styles.overviewBinPercent, { color: isFull ? '#d32f2f' : bin.color }]}>{bin.fill}%</Text>
                </View>
                <View style={styles.overviewTrack}>
                  <View style={[styles.overviewProgress, { width: `${bin.fill}%`, backgroundColor: isFull ? '#d32f2f' : bin.color }]} />
                </View>
              </View>
            );
          })}
        </View>
        <Text style={styles.lastCollected}>Thu gom gần nhất: {lobby.lastCleaned || 'Chưa có dữ liệu'}</Text>
        <TouchableOpacity accessibilityRole="button" onPress={recordCollection} style={styles.collectButton}>
          <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
          <Text style={styles.collectButtonText}>Ghi nhận đã thu gom</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: !!expandedSections.camera }}
        onPress={() => toggleSection('camera')}
        style={styles.accordionHeader}
      >
        <View style={styles.accordionIcon}><Ionicons name="videocam-outline" size={19} color="#1b5e20" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.accordionTitle}>Camera AI phân loại rác</Text>
          <Text style={styles.accordionHint}>{lobby.camera_url ? 'Xem luồng camera tại điểm tập kết' : 'Chưa có luồng camera'}</Text>
        </View>
        <Ionicons name={expandedSections.camera ? 'chevron-up' : 'chevron-down'} size={20} color="#1b5e20" />
      </TouchableOpacity>
      {expandedSections.camera && <View style={styles.accordionContent}>
      <View style={styles.cameraCard}>
        <View style={styles.liveRow}><View style={styles.liveDot} /><Text style={styles.liveText}>TRỰC TIẾP</Text></View>
        <View style={styles.cameraBox}>
          {lobby.camera_url && !cameraError ? (
            <WebView source={{ uri: lobby.camera_url }} style={styles.webview} scrollEnabled={false} onError={() => setCameraError(true)} onHttpError={() => setCameraError(true)} />
          ) : (
            <View style={styles.emptyCamera}>
              <Ionicons name={cameraError ? 'cloud-offline-outline' : 'videocam-outline'} size={34} color="#9295a7" />
              <Text style={styles.emptyCameraTitle}>{cameraError ? 'Không thể kết nối camera' : lobby.isHardwareSync ? 'Đang chờ kết nối camera' : 'Chưa cấu hình camera'}</Text>
              <Text style={styles.emptyCameraText}>{cameraError ? 'Kiểm tra mạng hoặc địa chỉ luồng camera.' : 'Luồng hình ảnh sẽ hiển thị tại đây khi thiết bị kết nối.'}</Text>
            </View>
          )}
        </View>
        <Text style={styles.cameraFoot}>{lobby.camera_url && !cameraError ? `Nguồn: ${lobby.camera_url}` : 'Camera tại điểm tập kết'}</Text>
      </View>
      </View>}

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: !!expandedSections.door }}
        onPress={() => toggleSection('door')}
        style={styles.accordionHeader}
      >
        <View style={styles.accordionIcon}><Ionicons name="lock-closed-outline" size={19} color="#1b5e20" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.accordionTitle}>Điều khiển cửa thả rác</Text>
          <Text style={styles.accordionHint}>Cửa hiện {lobby.is_door_open ? 'đang mở' : 'đang đóng'}</Text>
        </View>
        <Ionicons name={expandedSections.door ? 'chevron-up' : 'chevron-down'} size={20} color="#1b5e20" />
      </TouchableOpacity>
      {expandedSections.door && <View style={styles.accordionContent}>
      <View style={styles.controlCard}>
        <View style={[styles.lockIcon, { backgroundColor: lobby.is_door_open ? '#e8f5e9' : '#e3f2fd' }]}>
          <Ionicons name={lobby.is_door_open ? 'lock-open-outline' : 'lock-closed-outline'} size={22} color={lobby.is_door_open ? '#1b5e20' : '#0288d1'} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.controlTitle}>Cửa trạm · {lobby.building}</Text>
          <Text style={[styles.controlStatus, { color: lobby.is_door_open ? '#1b5e20' : '#f57c00' }]}>{lobby.is_door_open ? 'Đang mở' : 'Đang đóng'}</Text>
        </View>
        <Switch value={!!lobby.is_door_open} onValueChange={handleToggleDoor} trackColor={{ false: '#d7dce2', true: '#81c784' }} thumbColor={lobby.is_door_open ? '#1b5e20' : '#f4f3f4'} />
      </View>
      </View>}

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded: !!expandedSections.sensors }}
        onPress={() => toggleSection('sensors')}
        style={styles.accordionHeader}
      >
        <View style={styles.accordionIcon}><Ionicons name="speedometer-outline" size={19} color="#1b5e20" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.accordionTitle}>Cảm biến khoảng cách</Text>
          <Text style={styles.accordionHint}>{sensors.length} cảm biến tại trạm</Text>
        </View>
        <Ionicons name={expandedSections.sensors ? 'chevron-up' : 'chevron-down'} size={20} color="#1b5e20" />
      </TouchableOpacity>
      {expandedSections.sensors && <View style={styles.accordionContent}>
      <View style={styles.sensorHeading}>
        <Text style={styles.sectionTitle}>Khoảng cách theo từng ngăn</Text>
        <Text style={styles.threshold}>Ngưỡng {threshold}%</Text>
      </View>
      <View style={styles.sensorCard}>
        {sensors.map((sensor, index) => {
          const connected = connectionState === 'ONLINE' && sensor.sensor_ok !== false;
          return (
            <View key={sensor.key} style={[styles.sensorRow, index < sensors.length - 1 && styles.divider]}>
              <View style={[styles.sensorBar, { backgroundColor: sensor.color }]} />
              <Ionicons name={sensor.icon} size={18} color={sensor.color} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sensorName}>{sensor.name}</Text>
              </View>
              <View style={[styles.sensorBadge, { backgroundColor: connected ? '#e8f5e9' : '#ffebee' }]}>
                <Text style={{ color: connected ? '#1b5e20' : '#d32f2f', fontSize: 10, fontWeight: '700' }}>
                  {connected ? 'Đang kết nối' : 'Mất kết nối'}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
      </View>}
      <Text style={styles.closeHint}>Thông tin thiết bị được đồng bộ theo thời gian thực</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { backgroundColor: '#f8fbf8', borderRadius: 16, padding: 14, marginTop: 10, borderWidth: 1, borderColor: '#dce9dc' },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 16 },
  headingIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#1b5e20', alignItems: 'center', justifyContent: 'center' },
  heading: { color: '#1b5e20', fontSize: 17, fontWeight: '800' }, subheading: { color: '#68756a', fontSize: 11, marginTop: 2 },
  onlineBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#e8f5e9', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 20 },
  offlineBadge: { backgroundColor: '#fff3e0' }, dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#2e7d32' }, offlineDot: { backgroundColor: '#ef8b20' },
  onlineText: { color: '#2e7d32', fontSize: 9, fontWeight: '800' }, offlineText: { color: '#e77913' },
  staleBadge: { backgroundColor: '#fff3e0' }, staleDot: { backgroundColor: '#f57c00' }, staleText: { color: '#e77913' },
  lastDataRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: -8, marginBottom: 12, paddingLeft: 2 }, lastDataText: { color: '#748174', fontSize: 10 },
  thresholdCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: 12, backgroundColor: '#fff', marginBottom: 10, borderWidth: 1, borderColor: '#e5eee5' },
  thresholdCopy: { flex: 1 }, thresholdTitle: { color: '#222', fontSize: 13, fontWeight: '800' }, thresholdDescription: { color: '#777', fontSize: 10, marginTop: 3 },
  thresholdButton: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#e8f5e9', alignItems: 'center', justifyContent: 'center' }, thresholdValue: { color: '#1b5e20', fontWeight: '900', fontSize: 17, minWidth: 42, textAlign: 'center' },
  overviewCard: { padding: 13, backgroundColor: '#fff', borderRadius: 13, marginBottom: 10, borderWidth: 1, borderColor: '#e7ede7' },
  overviewTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, overviewTitle: { color: '#222', fontWeight: '800', fontSize: 14 }, overviewSubtitle: { color: '#858b85', fontSize: 10, marginTop: 3 },
  overviewStatus: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12 }, overviewStatusOk: { backgroundColor: '#e8f5e9' }, overviewStatusWarn: { backgroundColor: '#ffebee' }, overviewStatusText: { fontSize: 10, fontWeight: '800' },
  overviewStats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingVertical: 12, marginVertical: 8, backgroundColor: '#f7faf7', borderRadius: 10 }, overviewStat: { alignItems: 'center', flex: 1 }, overviewValue: { color: '#1b5e20', fontWeight: '900', fontSize: 19 }, overviewLabel: { color: '#777', fontSize: 10, marginTop: 2 }, overviewDivider: { width: 1, height: 30, backgroundColor: '#e3e9e3' },
  overviewBinList: { gap: 9, paddingTop: 2 }, overviewBin: { gap: 4 }, overviewBinLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, overviewBinNameWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 }, overviewBinName: { color: '#444', fontSize: 11, fontWeight: '600' }, overviewBinPercent: { fontSize: 11, fontWeight: '800' }, overviewTrack: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: '#edf0ed' }, overviewProgress: { height: '100%', borderRadius: 3 }, lastCollected: { color: '#858b85', fontSize: 10, marginTop: 11, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#eef1ee' },
  collectButton: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7, backgroundColor: '#1b5e20', paddingVertical: 11, borderRadius: 10, marginTop: 10 }, collectButtonText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  accordionHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 8, backgroundColor: '#edf5ed', borderRadius: 12, borderWidth: 1, borderColor: '#d6e7d6' },
  accordionIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }, accordionTitle: { color: '#1b5e20', fontWeight: '800', fontSize: 13 }, accordionHint: { color: '#748174', fontSize: 10, marginTop: 3 }, accordionContent: { paddingTop: 10 },
  sectionTitle: { color: '#1b5e20', fontWeight: '800', fontSize: 14, marginTop: 5, marginBottom: 8 },
  cameraCard: { backgroundColor: '#1a1a2e', borderRadius: 13, padding: 10, marginBottom: 12 },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, alignSelf: 'flex-start', backgroundColor: '#3b2028', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#ef5350' }, liveText: { color: '#ff8a80', fontSize: 9, fontWeight: '800' },
  cameraBox: { height: 180, borderRadius: 9, overflow: 'hidden', backgroundColor: '#111120' }, webview: { flex: 1, backgroundColor: 'transparent' },
  emptyCamera: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }, emptyCameraTitle: { color: '#e3e4eb', fontWeight: '700', fontSize: 13, marginTop: 8 }, emptyCameraText: { color: '#a4a6b5', fontSize: 11, textAlign: 'center', marginTop: 4 }, cameraFoot: { color: '#a5a7b5', textAlign: 'center', fontSize: 10, marginTop: 8 },
  controlCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 12 }, lockIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }, controlTitle: { color: '#242424', fontWeight: '700', fontSize: 13 }, controlStatus: { fontWeight: '700', fontSize: 11, marginTop: 3 },
  sensorHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, threshold: { color: '#a45b12', fontSize: 10, fontWeight: '700', marginBottom: 8 }, sensorCard: { backgroundColor: '#fff', borderRadius: 12, paddingHorizontal: 12, marginBottom: 4 },
  sensorRow: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 9 }, divider: { borderBottomWidth: 1, borderBottomColor: '#eef1ee' }, sensorBar: { width: 4, height: 34, borderRadius: 2 }, sensorName: { fontSize: 12, color: '#222', fontWeight: '700' }, sensorDistance: { fontSize: 10, color: '#747b75', marginTop: 3 }, sensorBadge: { borderRadius: 12, paddingHorizontal: 8, paddingVertical: 5 },
  closeHint: { fontSize: 10, color: '#778379', textAlign: 'center', marginTop: 8 },
});
