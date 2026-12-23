// Bike check: proves the hardware side works before any game exists. Shows the
// devices, live numbers, a gradient control (feel it in the legs) and every
// controller button as it is pressed (to confirm the button table on a device).
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GRADE_MAX, GRADE_MIN, useBike } from '../bike/BikeContext';
import type { PadButton } from '../ble/zwiftController';
import { GEAR_RATIOS } from '../sim/physics';

export default function BikeCheck() {
  const bike = useBike();
  const { onPad } = bike;
  const [held, setHeld] = useState<PadButton[]>([]);
  const [seen, setSeen] = useState<PadButton[]>([]);
  useEffect(() => onPad((b, down) => {
    setHeld((h) => (down ? [...h.filter((x) => x !== b), b] : h.filter((x) => x !== b)));
    if (down) setSeen((s) => (s.includes(b) ? s : [...s, b]));
  }), [onPad]);

  const connectedIds = new Set(bike.controllers.map((c) => c.id));
  const others = bike.found.filter((d) => !connectedIds.has(d.id) && !(d.role === 'trainer' && bike.trainer.status !== 'disconnected'));

  return (
    <ScrollView contentContainerStyle={st.page}>
      <View style={st.row}>
        <Stat label="km/h" value={(bike.live.speedMs * 3.6).toFixed(1)} />
        <Stat label="W" value={String(Math.round(bike.live.powerW))} />
        <Stat label="rpm" value={String(Math.round(bike.live.cadenceRpm))} />
        <Stat label={`gear · ${GEAR_RATIOS[bike.gear].toFixed(2)}`} value={String(bike.gear + 1)} />
      </View>

      <Text style={st.h}>Gradient {bike.gradePct}%</Text>
      <View style={st.row}>
        {[-5, -1, 1, 5].map((d) => (
          <Pressable key={d} style={st.btn} onPress={() => bike.setGrade(Math.max(GRADE_MIN, Math.min(GRADE_MAX, bike.gradePct + d)))}>
            <Text style={st.btnText}>{d > 0 ? `+${d}` : d}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={st.h}>Buttons</Text>
      <Text style={st.text}>Held: {held.join(', ') || 'none'}</Text>
      <Text style={st.dim}>Seen so far: {seen.join(', ') || 'press each button once'}</Text>

      <Text style={st.h}>Devices</Text>
      <Text style={st.text}>
        Trainer: {bike.trainer.name ?? 'none'} · {bike.trainer.status}{bike.trainer.mode ? ` · ${bike.trainer.mode}` : ''}
      </Text>
      {bike.controllers.map((c) => (
        <Pressable key={c.id} onLongPress={() => bike.forget(c.id)}>
          <Text style={st.text}>{c.name} · {c.status}{c.battery != null ? ` · ${c.battery}%` : ''}</Text>
        </Pressable>
      ))}
      {others.map((d) => (
        <Pressable key={d.id} style={st.btn} onPress={() => bike.connect(d)}>
          <Text style={st.btnText}>Connect {d.name}</Text>
        </Pressable>
      ))}
      <Pressable style={st.btn} onPress={bike.scan}>
        <Text style={st.btnText}>{bike.scanning ? 'Scanning…' : 'Scan again'}</Text>
      </Pressable>
      <Text style={st.dim}>Long-press a controller to forget it.</Text>

      <Text style={st.h}>Log</Text>
      {bike.log.slice(0, 30).map((l, i) => <Text key={i} style={st.dim}>{l}</Text>)}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.stat}>
      <Text style={st.value}>{value}</Text>
      <Text style={st.dim}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  page: { padding: 16, gap: 8 },
  row: { flexDirection: 'row', gap: 8 },
  stat: { flex: 1, backgroundColor: '#161b22', borderRadius: 10, padding: 10, alignItems: 'center' },
  value: { color: '#e6edf3', fontSize: 26, fontWeight: '700', fontVariant: ['tabular-nums'] },
  h: { color: '#e6edf3', fontSize: 16, fontWeight: '700', marginTop: 12 },
  text: { color: '#e6edf3', fontSize: 15 },
  dim: { color: '#8b949e', fontSize: 13 },
  btn: { flex: 1, backgroundColor: '#1f6feb', borderRadius: 10, padding: 12, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: '600' },
});
