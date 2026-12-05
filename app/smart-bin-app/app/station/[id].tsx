import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { onValue, ref, remove } from 'firebase/database';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LobbyMonitoringPanel from '../../components/LobbyMonitoringPanel';
import { db } from '../../config/firebaseConfig';
import { useSmartBin } from '../../constants/ApartmentContext';

type CollectionHistoryItem = {
  id: string;
  lobbyId: string;
  date?: string;
  time?: string;
  timestamp?: number;
  collector?: string;
  status?: string;
};

export default function StationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { lobbies, setSelectedLobbyId } = useSmartBin();
  const lobby = lobbies.find((item) => item.id === id);
  const [history, setHistory] = useState<CollectionHistoryItem[]>([]);
  const [historyExpanded, setHistoryExpanded] = useState(false);

  const confirmDeleteHistoryItem = (item: CollectionHistoryItem) => {
    Alert.alert('Xóa lần thu gom?', 'Mục này sẽ bị xóa khỏi lịch sử địa điểm.', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: () => {
          void remove(ref(db, `smart_bin/history/${item.id}`))
            .catch(() => Alert.alert('Không thể xóa', 'Vui lòng thử lại.'));
        },
      },
    ]);
  };

  const confirmDeleteAllHistory = () => {
    if (!history.length) return;
    Alert.alert('Xóa toàn bộ lịch sử?', `Xóa ${history.length} lần thu gom tại ${lobby?.name}?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa tất cả',
        style: 'destructive',
        onPress: () => {
          void Promise.all(history.map((item) => remove(ref(db, `smart_bin/history/${item.id}`))))
            .catch(() => Alert.alert('Không thể xóa', 'Vui lòng thử lại.'));
        },
      },
    ]);
  };

  useEffect(() => {
    if (lobby) setSelectedLobbyId(lobby.id);
  }, [lobby?.id, setSelectedLobbyId]);

  useEffect(() => {
    if (!lobby?.id) {
      setHistory([]);
      return;
    }
    const historyRef = ref(db, 'smart_bin/history');
    return onValue(historyRef, (snapshot) => {
      if (!snapshot.exists()) {
        setHistory([]);
        return;
      }
      const items = Object.entries(snapshot.val()).map(([key, value]) => ({
        id: key,
        ...(value as Omit<CollectionHistoryItem, 'id'>),
      })).filter((item) => item.lobbyId === lobby.id);
      items.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      setHistory(items);
    });
  }, [lobby?.id]);

  if (!lobby) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Thoát khỏi điểm tập kết" onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="arrow-back" size={22} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Không tìm thấy điểm tập kết</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Thoát khỏi điểm tập kết" onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>{lobby.name}</Text>
          <Text style={styles.headerSubtitle}>{lobby.building} · {lobby.location}</Text>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <LobbyMonitoringPanel key={lobby.id} lobby={lobby} />
        <View style={styles.historyCard}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ expanded: historyExpanded }}
            onPress={() => setHistoryExpanded((expanded) => !expanded)}
            style={styles.historyHeader}
          >
            <View style={styles.historyIcon}><Ionicons name="time-outline" size={18} color="#1b5e20" /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.historyTitle}>Lịch sử thu gom</Text>
              <Text style={styles.historySubtitle}>Các lần thu gom tại địa điểm này</Text>
            </View>
            <View style={styles.historyCount}><Text style={styles.historyCountText}>{history.length}</Text></View>
            <Ionicons name={historyExpanded ? 'chevron-up' : 'chevron-down'} size={20} color="#1b5e20" />
          </TouchableOpacity>
          {historyExpanded && <>
          {history.length > 0 && (
            <TouchableOpacity accessibilityRole="button" onPress={confirmDeleteAllHistory} style={styles.clearHistoryButton}>
              <Ionicons name="trash-outline" size={14} color="#b42318" />
              <Text style={styles.clearHistoryText}>Xóa lịch sử</Text>
            </TouchableOpacity>
          )}
          {history.length ? history.map((item, index) => (
            <View key={item.id} style={[styles.historyItem, index < history.length - 1 && styles.historyDivider]}>
              <View style={styles.historyCheck}><Ionicons name="checkmark" size={15} color="#2e7d32" /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.historyItemTitle}>Đã thu gom hoàn tất</Text>
                <Text style={styles.historyMeta}>{item.date || 'Ngày không rõ'} · {item.time || 'Giờ không rõ'}</Text>
                <Text style={styles.historyCollector}>Nhân viên: {item.collector || 'Chưa ghi nhận'}</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Xóa mục lịch sử" onPress={() => confirmDeleteHistoryItem(item)} style={styles.deleteHistoryButton}>
                <Ionicons name="trash-outline" size={17} color="#a1a7a1" />
              </TouchableOpacity>
            </View>
          )) : (
            <View style={styles.historyEmpty}>
              <Text style={styles.historyEmptyText}>Chưa có lần thu gom nào được ghi nhận.</Text>
            </View>
          )}
          </>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f0f4f0' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#1b5e20', paddingHorizontal: 14, paddingVertical: 12 },
  backButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.16)' },
  headerCopy: { flex: 1 },
  headerTitle: { color: '#fff', fontSize: 16, fontWeight: '800' },
  headerSubtitle: { color: '#d2e8d3', fontSize: 10, marginTop: 3 },
  content: { padding: 14, paddingBottom: 28 },
  historyCard: { backgroundColor: '#fff', borderRadius: 15, padding: 14, marginTop: 12, borderWidth: 1, borderColor: '#e5ece5' },
  historyHeader: { flexDirection: 'row', alignItems: 'center', gap: 9 }, historyIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#e8f5e9', alignItems: 'center', justifyContent: 'center' },
  historyTitle: { color: '#1b5e20', fontSize: 14, fontWeight: '800' }, historySubtitle: { color: '#858b85', fontSize: 10, marginTop: 2 }, historyCount: { minWidth: 26, height: 26, paddingHorizontal: 7, borderRadius: 13, backgroundColor: '#edf5ed', alignItems: 'center', justifyContent: 'center' }, historyCountText: { color: '#1b5e20', fontSize: 11, fontWeight: '800' },
  clearHistoryButton: { alignSelf: 'flex-end', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 6, marginTop: 8, backgroundColor: '#fff1f0', borderRadius: 8 }, clearHistoryText: { color: '#b42318', fontSize: 10, fontWeight: '700' },
  historyItem: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 11 }, historyDivider: { borderBottomWidth: 1, borderBottomColor: '#eef1ee' }, historyCheck: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#e8f5e9', alignItems: 'center', justifyContent: 'center' }, historyItemTitle: { color: '#333', fontSize: 12, fontWeight: '700' }, historyMeta: { color: '#68756a', fontSize: 10, marginTop: 3 }, historyCollector: { color: '#929892', fontSize: 10, marginTop: 3 }, deleteHistoryButton: { padding: 8 },
  historyEmpty: { paddingVertical: 18, alignItems: 'center' }, historyEmptyText: { color: '#858b85', fontSize: 11 },
});
