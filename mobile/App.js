import React, { useState } from 'react';
import {
  SafeAreaView,
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { WebView } from 'react-native-webview';
export default function App() {
  const [draft, setDraft] = useState(process.env.EXPO_PUBLIC_WEB_URL || ''),
    [url, setUrl] = useState(process.env.EXPO_PUBLIC_WEB_URL || ''),
    [error, setError] = useState('');
  function connect() {
    try {
      const u = new URL(draft);
      if (!['http:', 'https:'].includes(u.protocol)) throw Error();
      setUrl(u.origin);
      setError('');
    } catch {
      setError('Enter a valid Krikbuzz website URL.');
    }
  }
  if (!url)
    return (
      <SafeAreaView style={styles.root}>
        <View style={styles.setup}>
          <Text style={styles.title}>KRIKBUZZ LIVE</Text>
          <Text style={styles.text}>
            Enter the address of your running Krikbuzz web server.
          </Text>
          <TextInput
            style={styles.input}
            placeholder="https://your-krikbuzz-server"
            placeholderTextColor="#84939b"
            autoCapitalize="none"
            value={draft}
            onChangeText={setDraft}
          />
          <Pressable style={styles.button} onPress={connect}>
            <Text>Connect</Text>
          </Pressable>
          <Text style={styles.text}>{error}</Text>
        </View>
      </SafeAreaView>
    );
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.bar}>
        <Text style={styles.text}>Krikbuzz Live</Text>
        <Pressable onPress={() => setUrl('')}>
          <Text style={styles.text}>Change server</Text>
        </Pressable>
      </View>
      <WebView
        source={{ uri: url }}
        style={styles.web}
        startInLoadingState
        renderLoading={() => <ActivityIndicator color="#b9f869" style={styles.loading} />}
        onShouldStartLoadWithRequest={(r) => {
          try {
            if (new URL(r.url).origin === new URL(url).origin || r.url === 'about:blank')
              return true;
            if (r.url.startsWith('https:')) void Linking.openURL(r.url);
            return false;
          } catch {
            return false;
          }
        }}
        onError={(e) => setError(e.nativeEvent.description)}
        renderError={() => (
          <View style={styles.setup}>
            <Text style={styles.text}>Unable to open server. {error}</Text>
            <Pressable style={styles.button} onPress={() => setUrl('')}>
              <Text>Change server</Text>
            </Pressable>
          </View>
        )}
      />
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0b1116' },
  setup: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
  title: { color: '#b9f869', fontWeight: '900', fontSize: 25 },
  text: { color: '#eef5f1' },
  input: {
    borderWidth: 1,
    borderColor: '#354650',
    padding: 14,
    color: 'white',
    borderRadius: 8,
  },
  button: {
    backgroundColor: '#b9f869',
    padding: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  bar: { flexDirection: 'row', justifyContent: 'space-between', padding: 14 },
  web: { flex: 1, backgroundColor: '#0b1116' },
  loading: { position: 'absolute', top: '50%', left: '50%' },
});
