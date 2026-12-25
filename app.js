import config from "./firebase-config.js";
const V = "https://www.gstatic.com/firebasejs/10.14.1/firebase-";
const [{ initializeApp }, A, F] = await Promise.all(["app", "auth", "firestore"].map(n => import(`${V}${n}.js`)));

const fb = initializeApp(config);
const auth = A.getAuth(fb);
const db = F.initializeFirestore(fb, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
let shown = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let days = {}, months = {}, user = null, editing = "", stops = [];
const monthKey = () => ymd(shown).slice(0, 7);
const ref = (col, id) => F.doc(db, "users", user.uid, col, id);
const fail = e => alert("保存・同期に失敗しました：" + e.message);
const num = v => v === "" || v == null || !(Number(v) >= 0) ? null : Number(v);
const money = c => "$" + (c / 100).toFixed(2);

// 日本の祝日（2022年以降の祝日法。春分・秋分は計算による）
function isHoliday(date) {
  const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
  const nthMon = n => date.getDay() === 1 && Math.ceil(d / 7) === n;
  const eq = base => Math.floor(base + 0.242194 * (y - 1980)) - Math.floor((y - 1980) / 4);
  return ["1-1", "2-11", "2-23", "4-29", "5-3", "5-4", "5-5", "8-11", "11-3", "11-23"].includes(`${m}-${d}`)
    || (m === 1 && nthMon(2)) || (m === 7 && nthMon(3)) || (m === 9 && nthMon(3)) || (m === 10 && nthMon(2))
    || (m === 3 && d === eq(20.8431)) || (m === 9 && d === eq(23.2488));
}
function isOff(date) {
  const day = date.getDay();
  if (day === 0 || day === 6 || isHoliday(date)) return true;
  const near = n => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
  if (isHoliday(near(-1)) && isHoliday(near(1))) return true; // 国民の休日
  for (let n = -1; isHoliday(near(n)); n--) if (near(n).getDay() === 0) return true; // 振替休日
  return false;
}

function render() {
  const y = shown.getFullYear(), m = shown.getMonth(), key = monthKey();
  $("title").textContent = `${y}年${m + 1}月`;
  $("grid").replaceChildren();
  for (let i = 0; i < (shown.getDay() + 6) % 7; i++) $("grid").append(document.createElement("span"));
  const sum = { video: 0, image: 0, cents: 0 };
  const last = new Date(y, m + 1, 0).getDate();
  for (let d = 1; d <= last; d++) {
    const date = `${key}-${pad(d)}`, r = days[date] || {};
    const b = document.createElement("button");
    const v = num(r.videoDownloads), i = num(r.imageDownloads), c = num(r.salesCents);
    sum.video += v || 0; sum.image += i || 0; sum.cents += c || 0;
    b.innerHTML = `<b>${d}${r.memo ? " 📝" : ""}</b>
      <span class="video"><span class="word">動画 </span>${v ?? "—"}</span>
      <span class="image"><span class="word">画像 </span>${i ?? "—"}</span>
      <span>${c == null ? "" : money(c)}</span>
      <span>${r.videoRecord ? "<mark>★動画</mark>" : ""}${r.imageRecord ? "<mark>★画像</mark>" : ""}</span>`;
    if (date === ymd(new Date())) b.className = "now";
    else if (isOff(new Date(y, m, d))) b.className = "off";
    b.onclick = () => open(date);
    $("grid").append(b);
  }
  const bonus = m === 8 ? num(months[key]?.fireflyCents) : null;
  sum.cents += bonus || 0;
  $("bonusBox").hidden = m !== 8;
  const input = $("bonus");
  if (input.dataset.key !== key || document.activeElement !== input) input.value = bonus == null ? "" : (bonus / 100).toFixed(2);
  input.dataset.key = key;
  $("summary").innerHTML = [["動画DL", sum.video], ["画像DL", sum.image], ["合計DL", sum.video + sum.image], [bonus ? "売上（ボーナス込み）" : "売上", money(sum.cents)]]
    .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  const memo = $("monthMemo");
  if (memo.dataset.key !== key || document.activeElement !== memo) memo.value = months[key]?.memo || "";
  memo.dataset.key = key;
}

const form = $("form"), f = form.elements;
const showTotal = () => $("total").textContent = `合計 ${(Number(f.video.value) || 0) + (Number(f.image.value) || 0)} DL`;
function open(date) {
  const r = days[date] || {};
  editing = date;
  $("dayTitle").textContent = date.replace(/(\d+)-(\d+)-(\d+)/, "$1年$2月$3日");
  f.video.value = r.videoDownloads ?? "";
  f.image.value = r.imageDownloads ?? "";
  f.sales.value = r.salesCents == null ? "" : (r.salesCents / 100).toFixed(2);
  f.videoRecord.checked = !!r.videoRecord;
  f.imageRecord.checked = !!r.imageRecord;
  f.memo.value = r.memo || "";
  $("del").hidden = !days[date];
  showTotal();
  $("dialog").showModal();
}
form.oninput = showTotal;
form.onsubmit = e => {
  const action = e.submitter?.value;
  if (action === "save") F.setDoc(ref("days", editing), {
    videoDownloads: num(f.video.value), imageDownloads: num(f.image.value),
    salesCents: f.sales.value === "" ? null : Math.round(f.sales.value * 100),
    videoRecord: f.videoRecord.checked, imageRecord: f.imageRecord.checked,
    memo: f.memo.value, updatedAt: new Date().toISOString()
  }).catch(fail);
  if (action === "delete") {
    if (confirm("この日の記録とメモを削除しますか？")) F.deleteDoc(ref("days", editing)).catch(fail);
    else e.preventDefault();
  }
};
$("monthMemo").oninput = e => F.setDoc(ref("months", e.target.dataset.key), { memo: e.target.value }, { merge: true }).catch(fail);
$("bonus").onchange = e => {
  if (!e.target.reportValidity()) return;
  const cents = e.target.value === "" ? null : Math.round(e.target.value * 100);
  F.setDoc(ref("months", e.target.dataset.key), { fireflyCents: cents }, { merge: true }).catch(fail);
};

const move = n => { shown = new Date(shown.getFullYear(), shown.getMonth() + n, 1); render(); };
$("prev").onclick = () => move(-1);
$("next").onclick = () => move(1);
$("today").onclick = () => { shown = new Date(new Date().getFullYear(), new Date().getMonth(), 1); render(); };

$("export").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, days, months }, null, 2)], { type: "application/json" }));
  a.download = `stock-backup-${ymd(new Date())}.json`;
  a.click();
};
$("import").onclick = () => $("file").click();
$("file").onchange = async e => {
  try {
    const data = JSON.parse(await e.target.files[0].text());
    if (data.version !== 1 || !data.days || !data.months) throw new Error("このアプリのバックアップではありません");
    const list = [
      ...Object.entries(data.days).filter(([k]) => /^\d{4}-\d\d-\d\d$/.test(k)).map(x => ["days", ...x]),
      ...Object.entries(data.months).filter(([k]) => /^\d{4}-\d\d$/.test(k)).map(x => ["months", ...x])
    ];
    if (!confirm(`${list.length}件を復元します。同じ日・月の内容は上書きされます。`)) return;
    for (let i = 0; i < list.length; i += 400) {
      const batch = F.writeBatch(db);
      list.slice(i, i + 400).forEach(([col, id, value]) => batch.set(ref(col, id), value));
      batch.commit().catch(fail);
    }
  } catch (err) { alert("復元できませんでした：" + err.message); }
  finally { e.target.value = ""; }
};

$("auth").onclick = () => (user ? A.signOut(auth) : A.signInWithPopup(auth, new A.GoogleAuthProvider())).catch(fail);
A.onAuthStateChanged(auth, u => {
  stops.forEach(stop => stop());
  user = u; days = {}; months = {}; stops = [];
  $("app").hidden = !u;
  $("auth").textContent = u ? "ログアウト" : "Googleでログイン";
  $("status").textContent = u ? "読み込み中" : "";
  if (!u) return;
  const watch = (col, set) => F.onSnapshot(F.collection(db, "users", u.uid, col), { includeMetadataChanges: true }, s => {
    set(Object.fromEntries(s.docs.map(d => [d.id, d.data()])));
    $("status").textContent = s.metadata.hasPendingWrites ? "未同期の変更あり" : s.metadata.fromCache ? "端末内のデータを表示中" : "同期済み";
    render();
  }, fail);
  stops = [watch("days", x => days = x), watch("months", x => months = x)];
});
