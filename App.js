// ===================================================================
// WE ARE FRIENDS — single-file version (everything in one place so
// it's easy to upload from a phone). Edit the two constants right
// below with your own Supabase project values.
// ===================================================================
const SUPABASE_URL = "https://khlzvwxugqvsopecxdgd.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImtobHp2d3h1Z3F2c29wZWN4ZGdkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMyNjAzNTQsImV4cCI6MjA5ODgzNjM1NH0.PWFARUd7ZRXZQinSn614mOEEk9Yo2b3W8jp9m_Zbx0I";

import "react-native-url-polyfill/auto";
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, FlatList,
  KeyboardAvoidingView, Platform, Alert, ActivityIndicator, RefreshControl,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import Feather from "@expo/vector-icons/Feather";
import { StatusBar } from "expo-status-bar";

// ---------- Supabase client ----------
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

// ---------- Auth context ----------
const AuthContext = createContext(null);

function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, sess) => setSession(sess));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) { setProfile(null); return; }
    supabase.from("profiles").select("*").eq("id", session.user.id).single()
      .then(({ data }) => setProfile(data));
  }, [session]);

  const signUp = async (email, password, username) => {
    const { error } = await supabase.auth.signUp({ email, password, options: { data: { username } } });
    return { error };
  };
  const signIn = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error };
  };
  const signOut = () => supabase.auth.signOut();

  return (
    <AuthContext.Provider value={{ session, profile, loading, signUp, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}
const useAuth = () => useContext(AuthContext);

// ---------- Auth screen ----------
function AuthScreen() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!email || !password || (mode === "signup" && !username)) {
      Alert.alert("Missing info", "Please fill in all fields.");
      return;
    }
    setBusy(true);
    const { error } = mode === "login" ? await signIn(email, password) : await signUp(email, password, username);
    setBusy(false);
    if (error) Alert.alert("Error", error.message);
  };

  return (
    <KeyboardAvoidingView style={styles.wrap} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Text style={styles.wordmark}>WE ARE FRIENDS</Text>
      <Text style={styles.tag}>{mode === "login" ? "Welcome back" : "Create your account"}</Text>
      {mode === "signup" && (
        <TextInput style={styles.input} placeholder="Username" autoCapitalize="none" value={username} onChangeText={setUsername} />
      )}
      <TextInput style={styles.input} placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} />
      <TouchableOpacity style={styles.primaryBtn} onPress={submit} disabled={busy}>
        <Text style={styles.primaryBtnText}>{busy ? "Please wait..." : mode === "login" ? "Log in" : "Sign up"}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => setMode(mode === "login" ? "signup" : "login")}>
        <Text style={styles.switchText}>{mode === "login" ? "Don't have an account? Sign up" : "Already have an account? Log in"}</Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

// ---------- Feed screen ----------
function FeedScreen() {
  const { profile } = useAuth();
  const [posts, setPosts] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [drafts, setDrafts] = useState({});

  const loadPosts = async () => {
    const { data, error } = await supabase
      .from("posts")
      .select("*, profiles(username, avatar_color, avatar_emoji), likes(user_id), comments(id, body, author_id, profiles(username))")
      .order("created_at", { ascending: false });
    if (!error) setPosts(data || []);
  };

  useEffect(() => { loadPosts(); }, []);

  const onRefresh = async () => { setRefreshing(true); await loadPosts(); setRefreshing(false); };

  const toggleLike = async (post) => {
    const liked = post.likes.some((l) => l.user_id === profile.id);
    if (liked) await supabase.from("likes").delete().eq("post_id", post.id).eq("user_id", profile.id);
    else await supabase.from("likes").insert({ post_id: post.id, user_id: profile.id });
    loadPosts();
  };

  const submitComment = async (post) => {
    const body = (drafts[post.id] || "").trim();
    if (!body) return;
    await supabase.from("comments").insert({ post_id: post.id, author_id: profile.id, body });
    setDrafts((d) => ({ ...d, [post.id]: "" }));
    loadPosts();
  };

  return (
    <FlatList
      data={posts}
      keyExtractor={(p) => p.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      ListEmptyComponent={<Text style={styles.empty}>No posts yet. Be the first to share something!</Text>}
      renderItem={({ item }) => {
        const liked = item.likes.some((l) => l.user_id === profile.id);
        return (
          <View style={styles.card}>
            <View style={styles.rowCenter}>
              <View style={[styles.avatar, { backgroundColor: item.profiles?.avatar_color || "#ccc" }]}>
                <Text>{item.profiles?.avatar_emoji}</Text>
              </View>
              <Text style={styles.author}>{item.profiles?.username}</Text>
            </View>
            <View style={[styles.media, { backgroundColor: item.media_color || "#FAFAFA" }]}>
              <Text style={{ fontSize: 48 }}>{item.media_emoji}</Text>
            </View>
            <View style={{ flexDirection: "row", padding: 10 }}>
              <TouchableOpacity onPress={() => toggleLike(item)} style={{ marginRight: 16 }}>
                <Feather name="heart" size={22} color={liked ? "#ED4956" : "#262626"} />
              </TouchableOpacity>
              <Feather name="message-circle" size={22} color="#262626" />
            </View>
            <Text style={styles.likeCount}>{item.likes.length} likes</Text>
            {!!item.caption && <Text style={styles.caption}><Text style={{ fontWeight: "700" }}>{item.profiles?.username} </Text>{item.caption}</Text>}
            {item.comments.slice(0, 3).map((c) => (
              <Text key={c.id} style={styles.comment}><Text style={{ fontWeight: "700" }}>{c.profiles?.username} </Text>{c.body}</Text>
            ))}
            <View style={styles.commentRow}>
              <TextInput
                style={styles.commentInput}
                placeholder="Add a comment..."
                value={drafts[item.id] || ""}
                onChangeText={(t) => setDrafts((d) => ({ ...d, [item.id]: t }))}
              />
              <TouchableOpacity onPress={() => submitComment(item)}>
                <Text style={styles.postBtn}>Post</Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      }}
    />
  );
}

// ---------- Create post screen ----------
const SWATCHES = ["#FF3D7F", "#2DD4BF", "#FFC24B", "#7C5CFF", "#FF6B5B", "#FAFAFA"];
const EMOJIS = ["🦊", "🌙", "🌊", "🔥", "🌵", "🐝", "🍄", "⚡"];

function CreatePostScreen({ navigation }) {
  const { profile } = useAuth();
  const [caption, setCaption] = useState("");
  const [color, setColor] = useState(SWATCHES[0]);
  const [emoji, setEmoji] = useState(EMOJIS[0]);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    await supabase.from("posts").insert({ author_id: profile.id, caption, media_color: color, media_emoji: emoji });
    setBusy(false);
    setCaption("");
    navigation.navigate("Feed");
  };

  return (
    <View style={styles.wrapPad}>
      <Text style={styles.label}>Pick a color</Text>
      <FlatList horizontal data={SWATCHES} keyExtractor={(c) => c} renderItem={({ item }) => (
        <TouchableOpacity onPress={() => setColor(item)} style={[styles.swatch, { backgroundColor: item, borderWidth: color === item ? 3 : 0 }]} />
      )} />
      <Text style={styles.label}>Pick an emoji</Text>
      <FlatList horizontal data={EMOJIS} keyExtractor={(e) => e} renderItem={({ item }) => (
        <TouchableOpacity onPress={() => setEmoji(item)} style={[styles.emojiBtn, { borderWidth: emoji === item ? 2 : 0 }]}>
          <Text style={{ fontSize: 22 }}>{item}</Text>
        </TouchableOpacity>
      )} />
      <View style={[styles.preview, { backgroundColor: color }]}><Text style={{ fontSize: 48 }}>{emoji}</Text></View>
      <TextInput style={styles.inputMultiline} placeholder="Write a caption..." value={caption} onChangeText={setCaption} multiline />
      <TouchableOpacity style={styles.primaryBtn} onPress={submit} disabled={busy}>
        <Text style={styles.primaryBtnText}>{busy ? "Sharing..." : "Share post"}</Text>
      </TouchableOpacity>
    </View>
  );
}

// ---------- Profile screen ----------
function ProfileScreen() {
  const { profile, signOut } = useAuth();
  const [myPosts, setMyPosts] = useState([]);

  useEffect(() => {
    if (!profile) return;
    supabase.from("posts").select("*").eq("author_id", profile.id).order("created_at", { ascending: false })
      .then(({ data }) => setMyPosts(data || []));
  }, [profile]);

  if (!profile) return null;

  return (
    <View style={styles.profileWrap}>
      <View style={[styles.avatarBig, { backgroundColor: profile.avatar_color }]}><Text style={{ fontSize: 30 }}>{profile.avatar_emoji}</Text></View>
      <Text style={styles.username}>{profile.username}</Text>
      <Text style={styles.bio}>{profile.bio}</Text>
      <Text style={styles.postCount}>{myPosts.length} posts</Text>
      <FlatList
        data={myPosts}
        numColumns={3}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => (
          <View style={[styles.gridCell, { backgroundColor: item.media_color || "#FAFAFA" }]}>
            <Text style={{ fontSize: 22 }}>{item.media_emoji}</Text>
          </View>
        )}
      />
      <TouchableOpacity style={{ marginTop: 20, marginBottom: 20 }} onPress={signOut}>
        <Text style={{ color: "#ED4956", fontWeight: "700", fontSize: 14 }}>Log out</Text>
      </TouchableOpacity>
    </View>
  );
}

// ---------- DM list screen ----------
function DMListScreen({ navigation }) {
  const { profile } = useAuth();
  const [people, setPeople] = useState([]);

  useEffect(() => {
    if (!profile) return;
    supabase.from("profiles").select("*").neq("id", profile.id).then(({ data }) => setPeople(data || []));
  }, [profile]);

  return (
    <FlatList
      data={people}
      keyExtractor={(p) => p.id}
      contentContainerStyle={{ padding: 12 }}
      ListEmptyComponent={<Text style={styles.empty}>No other users yet.</Text>}
      renderItem={({ item }) => (
        <TouchableOpacity style={styles.dmRow} onPress={() => navigation.navigate("Chat", { other: item })}>
          <View style={[styles.avatar, { backgroundColor: item.avatar_color }]}><Text>{item.avatar_emoji}</Text></View>
          <Text style={{ fontSize: 14, fontWeight: "600" }}>{item.username}</Text>
        </TouchableOpacity>
      )}
    />
  );
}

// ---------- Chat screen ----------
function ChatScreen({ route }) {
  const { other } = route.params;
  const { profile } = useAuth();
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const listRef = useRef(null);

  useEffect(() => {
    if (!profile) return;
    const load = async () => {
      const { data } = await supabase.from("messages").select("*")
        .or(`and(sender_id.eq.${profile.id},recipient_id.eq.${other.id}),and(sender_id.eq.${other.id},recipient_id.eq.${profile.id})`)
        .order("created_at", { ascending: true });
      setMessages(data || []);
    };
    load();

    const channel = supabase.channel(`dm-${[profile.id, other.id].sort().join("-")}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const m = payload.new;
        const belongs = (m.sender_id === profile.id && m.recipient_id === other.id) || (m.sender_id === other.id && m.recipient_id === profile.id);
        if (belongs) setMessages((prev) => [...prev, m]);
      }).subscribe();

    return () => supabase.removeChannel(channel);
  }, [profile, other]);

  const send = async () => {
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    await supabase.from("messages").insert({ sender_id: profile.id, recipient_id: other.id, body });
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={{ padding: 12 }}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.sender_id === profile.id ? styles.mine : styles.theirs]}>
            <Text style={{ color: item.sender_id === profile.id ? "#fff" : "#262626" }}>{item.body}</Text>
          </View>
        )}
      />
      <View style={styles.chatInputRow}>
        <TextInput style={styles.chatInput} placeholder="Message..." value={draft} onChangeText={setDraft} />
        <TouchableOpacity onPress={send}><Text style={styles.postBtn}>Send</Text></TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

// ---------- Navigation ----------
const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function DMStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="DMList" component={DMListScreen} options={{ title: "Messages" }} />
      <Stack.Screen name="Chat" component={ChatScreen} options={({ route }) => ({ title: route.params.other.username })} />
    </Stack.Navigator>
  );
}

function MainTabs() {
  return (
    <Tab.Navigator screenOptions={{ tabBarShowLabel: false }}>
      <Tab.Screen name="Feed" component={FeedScreen} options={{ tabBarIcon: ({ color, size }) => <Feather name="home" size={size} color={color} /> }} />
      <Tab.Screen name="Create" component={CreatePostScreen} options={{ tabBarIcon: ({ color, size }) => <Feather name="plus-square" size={size} color={color} /> }} />
      <Tab.Screen name="Messages" component={DMStack} options={{ headerShown: false, tabBarIcon: ({ color, size }) => <Feather name="send" size={size} color={color} /> }} />
      <Tab.Screen name="Profile" component={ProfileScreen} options={{ tabBarIcon: ({ color, size }) => <Feather name="user" size={size} color={color} /> }} />
    </Tab.Navigator>
  );
}

function Root() {
  const { session, loading } = useAuth();
  if (loading) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator size="large" color="#0095F6" /></View>;
  }
  return (
    <NavigationContainer>
      <StatusBar style="dark" />
      {session ? <MainTabs /> : <AuthScreen />}
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Root />
    </AuthProvider>
  );
}

// ---------- Styles ----------
const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: "#fff", padding: 24, justifyContent: "center" },
  wrapPad: { flex: 1, backgroundColor: "#fff", padding: 16 },
  wordmark: { fontSize: 32, fontWeight: "800", textAlign: "center", letterSpacing: 2, color: "#262626" },
  tag: { textAlign: "center", color: "#8E8E8E", marginTop: 6, marginBottom: 24, fontSize: 14 },
  input: { backgroundColor: "#FAFAFA", borderWidth: 1, borderColor: "#DBDBDB", borderRadius: 8, padding: 12, fontSize: 14, marginBottom: 10 },
  inputMultiline: { backgroundColor: "#FAFAFA", borderWidth: 1, borderColor: "#DBDBDB", borderRadius: 8, padding: 12, minHeight: 70, fontSize: 14 },
  primaryBtn: { backgroundColor: "#0095F6", borderRadius: 8, padding: 14, alignItems: "center", marginTop: 8 },
  primaryBtnText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  switchText: { textAlign: "center", color: "#0095F6", marginTop: 16, fontWeight: "600", fontSize: 13 },
  card: { borderBottomWidth: 1, borderBottomColor: "#EFEFEF", paddingBottom: 8 },
  rowCenter: { flexDirection: "row", alignItems: "center", padding: 10, gap: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  avatarBig: { width: 70, height: 70, borderRadius: 35, alignItems: "center", justifyContent: "center" },
  author: { fontWeight: "700", fontSize: 14 },
  media: { width: "100%", aspectRatio: 1, alignItems: "center", justifyContent: "center" },
  likeCount: { fontWeight: "700", paddingHorizontal: 12, fontSize: 13 },
  caption: { paddingHorizontal: 12, paddingTop: 4, fontSize: 14 },
  comment: { paddingHorizontal: 12, paddingTop: 2, fontSize: 13 },
  commentRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 6, borderTopWidth: 1, borderTopColor: "#F2F2F2", marginTop: 6 },
  commentInput: { flex: 1, fontSize: 14, paddingVertical: 6 },
  postBtn: { color: "#0095F6", fontWeight: "700" },
  empty: { textAlign: "center", color: "#8E8E8E", padding: 40 },
  label: { fontSize: 12, color: "#8E8E8E", textTransform: "uppercase", marginBottom: 8, marginTop: 12 },
  swatch: { width: 36, height: 36, borderRadius: 18, marginRight: 10, borderColor: "#262626" },
  emojiBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#FAFAFA", alignItems: "center", justifyContent: "center", marginRight: 10, borderColor: "#0095F6" },
  preview: { width: "100%", aspectRatio: 1.6, borderRadius: 8, alignItems: "center", justifyContent: "center", marginVertical: 16 },
  profileWrap: { flex: 1, backgroundColor: "#fff", alignItems: "center", paddingTop: 24 },
  username: { fontSize: 18, fontWeight: "700", marginTop: 10 },
  bio: { fontSize: 13, color: "#8E8E8E", marginTop: 4, textAlign: "center", paddingHorizontal: 24 },
  postCount: { fontSize: 13, color: "#262626", marginTop: 8, marginBottom: 8 },
  gridCell: { width: 100, height: 100, margin: 1, alignItems: "center", justifyContent: "center" },
  dmRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#F2F2F2" },
  bubble: { maxWidth: "75%", padding: 10, borderRadius: 16, marginBottom: 8 },
  mine: { backgroundColor: "#0095F6", alignSelf: "flex-end" },
  theirs: { backgroundColor: "#EFEFEF", alignSelf: "flex-start" },
  chatInputRow: { flexDirection: "row", alignItems: "center", padding: 10, borderTopWidth: 1, borderTopColor: "#DBDBDB", gap: 10 },
  chatInput: { flex: 1, backgroundColor: "#FAFAFA", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8 },
});
