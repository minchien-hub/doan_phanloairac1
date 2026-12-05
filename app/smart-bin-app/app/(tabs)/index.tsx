import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lobby, useSmartBin } from '../../constants/ApartmentContext';

export default function HomeScreen() {
  const {
    lobbies,
    thresholdLimit,
    hasWarning,
    notifyEnabled,
  } = useSmartBin();

  const [listMode, setListMode] = useState<'all' | 'needs-cleaning'>('all');
  const alertedStationsRef = useRef<Set<string>>(new Set());

  // Điểm cần dọn là các trạm có ít nhất một ngăn chạm ngưỡng.
  const fullLobbies = lobbies.filter((st) => {
    const limit = st.threshold !== undefined ? st.threshold : thresholdLimit;
    return st.bins && Object.values(st.bins).some((b) => b.fill_percent >= limit);
  });
  const filteredLobbies = useMemo(
    () => listMode === 'all' ? lobbies : fullLobbies,
    [listMode, lobbies, thresholdLimit]
  );
  const sortedLobbies = useMemo(() => [...filteredLobbies].sort((a, b) => {
    const getPriority = (lobby: Lobby) => {
      const limit = lobby.threshold ?? thresholdLimit;
      const fills = Object.values(lobby.bins || {}).map((bin) => Number(bin.fill_percent) || 0);
      return {
        fullCount: fills.filter((fill) => fill >= limit).length,
        nearCount: fills.filter((fill) => fill >= limit - 15 && fill < limit).length,
        maxFill: Math.max(0, ...fills),
      };
    };
    const first = getPriority(a);
    const second = getPriority(b);
    return second.fullCount - first.fullCount || second.maxFill - first.maxFill || second.nearCount - first.nearCount;
  }), [filteredLobbies, thresholdLimit]);
  const hardwareOnline = lobbies.some((lobby) => lobby.isHardwareSync && lobby.status === 'ONLINE');

  // Hiển thị thông báo popup khi có trạm vượt ngưỡng (nếu cài đặt bật)
  useEffect(() => {
    if (!notifyEnabled) return;

    const unalertedFullLobbies = fullLobbies.filter(
      (st) => !alertedStationsRef.current.has(st.id)
    );

    if (unalertedFullLobbies.length > 0) {
      unalertedFullLobbies.forEach((st) => alertedStationsRef.current.add(st.id));
      const names = unalertedFullLobbies.map((s) => `${s.name} (${s.building})`).join('\n• ');
      Alert.alert(
        'Cảnh Báo Rác Đầy! ⚠️',
        `Phát hiện trạm rác đã đạt hoặc vượt ngưỡng cảnh báo:\n\n• ${names}\n\nVui lòng nhanh chóng điều phối nhân viên thu gom rác.`
      );
    }

    // Xóa khỏi danh sách đã cảnh báo nếu trạm đã được dọn sạch
    const currentFullIds = new Set(fullLobbies.map((s) => s.id));
    alertedStationsRef.current.forEach((id) => {
      if (!currentFullIds.has(id)) {
        alertedStationsRef.current.delete(id);
      }
    });
  }, [fullLobbies, notifyEnabled, thresholdLimit]);

  const getLobbyOverallStatus = (st: Lobby) => {
    if (!st.bins || Object.keys(st.bins).length === 0) {
      return { text: 'Bình thường', color: '#2e7d32', bg: '#e8f5e9', isFull: false };
    }
    const limit = st.threshold !== undefined ? st.threshold : thresholdLimit;
    const fills = Object.values(st.bins).map((b) => b.fill_percent || 0);
    const maxPct = Math.max(...fills, 0);

    if (maxPct >= limit) {
      return { text: 'Cần thu gom', color: '#d32f2f', bg: '#ffebee', isFull: true };
    }
    if (maxPct >= limit - 15) {
      return { text: 'Sắp đầy', color: '#f57c00', bg: '#fff3e0', isFull: false };
    }
    return { text: 'Bình thường', color: '#2e7d32', bg: '#e8f5e9', isFull: false };
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* ===== HEADER QUẢN LÝ THU GOM ===== */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.headerIconBox}>
            <Ionicons name="trash" size={20} color="#fff" />
          </View>
          <View>
            <Text style={styles.headerTitle}>Quản Lý Thu Gom Rác</Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          <TouchableOpacity
            style={[styles.notifBtn, hasWarning && styles.notifBtnWarn]}
            onPress={() => router.push('/(tabs)/notifications')}
          >
            <Ionicons
              name={hasWarning ? 'notifications' : 'notifications-outline'}
              size={20}
              color={hasWarning ? '#d32f2f' : '#fff'}
            />
            {hasWarning && <View style={styles.redDot} />}
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* ===== STATS ROW ===== */}
        <View style={styles.statsRow}>
          <TouchableOpacity accessibilityRole="button" onPress={() => setListMode('all')} style={[styles.statCard, listMode === 'all' && styles.statCardActive, { borderTopColor: '#1b5e20' }]}>
            <Text style={styles.statNumber}>{lobbies.length}</Text>
            <Text style={styles.statLabel}>Điểm tập kết</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" onPress={() => setListMode('needs-cleaning')} style={[styles.statCard, listMode === 'needs-cleaning' && styles.statCardActive, { borderTopColor: fullLobbies.length > 0 ? '#f57c00' : '#1b5e20' }]}>
            <Text
              style={[
                styles.statNumber,
                { color: fullLobbies.length > 0 ? '#f57c00' : '#1b5e20' },
              ]}
            >
              {fullLobbies.length}
            </Text>
            <Text style={styles.statLabel}>Cần dọn rác</Text>
          </TouchableOpacity>
        </View>

        {/* ===== ALERT BANNER ===== */}
        {fullLobbies.length > 0 ? (
          <View style={[styles.alertBanner, styles.alertBannerWarn]}>
            <Ionicons name="warning" size={18} color="#d32f2f" />
            <Text style={[styles.alertBannerText, { color: '#d32f2f' }]}>
              Có {fullLobbies.length} điểm tập kết cần dọn ({thresholdLimit}%). Cần điều phối thu gom ngay!
            </Text>
          </View>
        ) : (
          <View style={[styles.alertBanner, styles.alertBannerOk]}>
            <Ionicons name="checkmark-circle" size={18} color="#2e7d32" />
            <Text style={[styles.alertBannerText, { color: '#2e7d32' }]}>
              Tất cả điểm tập kết đang trong ngưỡng an toàn
            </Text>
          </View>
        )}

        {/* ===== LOBBY CARDS LIST ===== */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>{listMode === 'all' ? 'Các điểm tập kết' : 'Các điểm cần dọn rác'}</Text>
          <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>{hardwareOnline ? 'Đang đồng bộ' : 'Thiết bị ngoại tuyến'}</Text>
          </View>
        </View>

        {sortedLobbies.map((st) => {
          const statusInfo = getLobbyOverallStatus(st);
          const organicData = st.bins?.organic || { fill_percent: 0, distance_cm: 0, status: 'NORMAL' };
          const recycleData = st.bins?.recycle || { fill_percent: 0, distance_cm: 0, status: 'NORMAL' };
          const nonRecycleData = st.bins?.non_recycle || { fill_percent: 0, distance_cm: 0, status: 'NORMAL' };
          const hazardousData = st.bins?.hazardous || { fill_percent: 0, distance_cm: 0, status: 'NORMAL' };

          const binItems = [
            { name: 'Hữu cơ', color: '#2e7d32', data: organicData },
            { name: 'Tái chế', color: '#0288d1', data: recycleData },
            { name: 'Vô cơ', color: '#555555', data: nonRecycleData },
            { name: 'Nguy hại', color: '#d32f2f', data: hazardousData },
          ];
          const binThreshold = st.threshold ?? thresholdLimit;
          const binsToClean = binItems
            .filter((bin) => (Number(bin.data.fill_percent) || 0) >= binThreshold)
            .map((bin) => `${bin.name} ${Math.round(Number(bin.data.fill_percent) || 0)}%`);

          return (
            <TouchableOpacity
              key={st.id}
              accessibilityRole="button"
              accessibilityLabel={`Mở bảng điều khiển ${st.name}`}
              activeOpacity={0.85}
              onPress={() => router.push({ pathname: '/station/[id]', params: { id: st.id } })}
              style={[styles.lobbyCard, statusInfo.isFull && styles.lobbyCardAlert]}
            >
              {/* Card Header */}
              <View style={styles.lobbyHeader}>
                <View style={{ flex: 1 }}>
                  <View style={styles.lobbyTitleRow}>
                    <Text style={styles.lobbyName}>{st.name}</Text>
                  </View>
                  <Text style={styles.lobbyLocation}>
                    <Ionicons
                      name="location-outline"
                      size={12}
                      color={statusInfo.isFull ? '#d32f2f' : '#888'}
                    />{' '}
                    {st.location} (
                    <Text
                      style={[
                        styles.buildingText,
                        statusInfo.isFull && styles.buildingTextRed,
                      ]}
                    >
                      {st.building}
                    </Text>
                    )
                  </Text>
                </View>

                <View style={[styles.statusBadge, { backgroundColor: statusInfo.bg }]}>
                  <Text style={[styles.statusBadgeText, { color: statusInfo.color }]}>
                    {statusInfo.text}
                  </Text>
                </View>
              </View>

              {/* 4 Mini Progress Bars */}
              <View style={styles.binsGrid}>
                {binItems.map((comp) => {
                  const pct = Math.min(Math.max(comp.data.fill_percent || 0, 0), 100);
                  const stThreshold = st.threshold !== undefined ? st.threshold : thresholdLimit;
                  const isCompFull = pct >= stThreshold;
                  return (
                    <View key={comp.name} style={styles.binCol}>
                      <View style={styles.binColHeader}>
                        <Text style={styles.binColName}>{comp.name}</Text>
                        <Text
                          style={[
                            styles.binColPct,
                            { color: isCompFull ? '#d32f2f' : comp.color },
                          ]}
                        >
                          {pct}%
                        </Text>
                      </View>
                      <View style={styles.miniBarBg}>
                        <View
                          style={[
                            styles.miniBarFill,
                            {
                              width: `${pct}%`,
                              backgroundColor: isCompFull ? '#d32f2f' : comp.color,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>

              {binsToClean.length > 0 && (
                <View style={styles.fullBinsNotice}>
                  <Ionicons name="alert-circle" size={14} color="#c62828" />
                  <Text style={styles.fullBinsNoticeText}>Cần dọn: {binsToClean.join(' · ')}</Text>
                </View>
              )}
              {st.status !== 'ONLINE' && (
                <Text style={styles.offlineDataNote}>Thiết bị ngoại tuyến · số liệu chưa được xác nhận</Text>
              )}

              {/* Lobby Footer */}
              <View style={styles.lobbyFooter}>
                <Text style={styles.lastCleanText}>
                  <Ionicons name="time-outline" size={11} color="#888" /> Thu gom: {st.lastCleaned || 'Hôm nay'}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}

        {filteredLobbies.length === 0 && (
          <View style={styles.emptyState}>
            <Ionicons name="checkmark-circle-outline" size={34} color="#2e7d32" />
            <Text style={styles.emptyStateTitle}>Chưa có điểm nào cần dọn</Text>
            <Text style={styles.emptyStateText}>Các thùng rác hiện vẫn dưới ngưỡng thu gom.</Text>
          </View>
        )}

        <View style={{ height: 20 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f0f4f0' },
  header: {
    backgroundColor: '#1b5e20',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  headerIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  headerTitle: { fontSize: 18, fontWeight: 'bold', color: '#fff' },
  headerSubtitle: { fontSize: 11, color: '#c8e6c9', marginTop: 2 },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  notifBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  notifBtnWarn: { backgroundColor: '#ffebee' },
  redDot: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#d32f2f',
  },
  scrollContent: { padding: 16, paddingBottom: 24 },

  // Stats
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  statCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
    borderTopWidth: 3,
    elevation: 2,
  },
  statCardActive: { backgroundColor: '#f2fbf2', borderWidth: 1, borderColor: '#b5d8b7' },
  statNumber: { fontSize: 20, fontWeight: 'bold', color: '#1b5e20' },
  statLabel: { fontSize: 10, color: '#888', marginTop: 2 },
  onlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 24,
    backgroundColor: '#e1f5fe',
    paddingHorizontal: 6,
    borderRadius: 12,
    gap: 4,
  },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#0288d1' },
  onlinePillText: { fontSize: 10, fontWeight: 'bold', color: '#0288d1' },

  // Alert Banner
  alertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
    gap: 8,
  },
  alertBannerOk: { backgroundColor: '#e8f5e9' },
  alertBannerWarn: { backgroundColor: '#ffebee' },
  alertBannerText: { fontSize: 12, fontWeight: '600', flex: 1 },

  // Filter
  filterSection: { marginBottom: 12 },
  filterScroll: { gap: 8 },
  filterChip: {
    backgroundColor: '#fff',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  filterChipActive: { backgroundColor: '#1b5e20', borderColor: '#1b5e20' },
  filterChipText: { fontSize: 12, color: '#555', fontWeight: '500' },
  filterChipTextActive: { color: '#fff', fontWeight: 'bold' },

  // Section Header
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 15, fontWeight: 'bold', color: '#1b5e20' },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#4caf50' },
  liveText: { fontSize: 11, color: '#4caf50', fontWeight: 'bold' },

  // Lobby Cards
  lobbyCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    elevation: 2,
    borderLeftWidth: 4,
    borderLeftColor: '#1b5e20',
  },
  lobbyCardAlert: {
    borderLeftColor: '#d32f2f',
    backgroundColor: '#fffcfc',
  },
  emptyState: { backgroundColor: '#fff', borderRadius: 14, padding: 24, alignItems: 'center', gap: 7 },
  emptyStateTitle: { color: '#1b5e20', fontSize: 15, fontWeight: '700' },
  emptyStateText: { color: '#777', fontSize: 12, textAlign: 'center' },
  fullBinsNotice: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: -4, marginBottom: 10, backgroundColor: '#fff1f1', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 7 },
  fullBinsNoticeText: { flex: 1, color: '#b71c1c', fontSize: 10, fontWeight: '700' },
  offlineDataNote: { color: '#a56a18', backgroundColor: '#fff8e8', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 6, fontSize: 9, marginTop: -4, marginBottom: 8 },
  lobbyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  lobbyTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lobbyName: { fontSize: 15, fontWeight: 'bold', color: '#222' },
  hardwareBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#e1f5fe',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 2,
  },
  hardwareText: { fontSize: 9, fontWeight: 'bold', color: '#0288d1' },
  lobbyLocation: { fontSize: 11, color: '#777', marginTop: 3 },
  buildingText: { color: '#777' },
  buildingTextRed: { color: '#d32f2f', fontWeight: 'bold', fontSize: 12 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 },
  statusBadgeText: { fontSize: 10, fontWeight: 'bold' },

  // Bins Grid
  binsGrid: {
    flexDirection: 'row',
    backgroundColor: '#fbfbfb',
    borderRadius: 10,
    padding: 10,
    gap: 8,
    marginBottom: 12,
  },
  binCol: { flex: 1 },
  binColHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  binColName: { fontSize: 10, color: '#666', fontWeight: '600' },
  binColPct: { fontSize: 10, fontWeight: 'bold' },
  miniBarBg: { height: 6, backgroundColor: '#e0e0e0', borderRadius: 3, overflow: 'hidden' },
  miniBarFill: { height: '100%', borderRadius: 3 },

  // Footer
  lobbyFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    paddingTop: 10,
  },
  lastCleanText: { fontSize: 10, color: '#888' },
});
