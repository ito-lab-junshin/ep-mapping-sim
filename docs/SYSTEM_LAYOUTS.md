# Phase 9 — 3 システムの画面レイアウト再現（SYSTEM_LAYOUTS）

設計書 §8 の「公開情報から受ける印象を再現」を、配色・用語だけでなく **画面構成（レイアウト）** まで広げる。
根拠は伊藤先生が提供した公開スクリーンショットから起こしたワイヤーフレーム 3 枚（`docs/wireframes/`）。
商標・ロゴ・アイコン画像・実データは再現しない。各社と無関係の非公式再現であることをアプリ内に表示し続ける。

## 0. 方針

- `src/systems/<id>/Layout.tsx` を 3 つ作り、`App.tsx` はテーマに応じて Layout を切り替えるだけにする。
- 3D ビュー・EGM 描画・パネル類は既存コンポーネントを **部品として再利用** し、Layout は「配置と枠の見た目」だけを担当する。
  コアも、既存の操作（カテーテル配置・刺激・通電・マップ）も変えない。
- 部品は Layout から渡される `slot` 名で描画位置が決まる（例：`<MapView slot="main" />`、`<EgmPanel slot="bottom" />`）。
- 各 Layout は「表示タイプ」を持てる（CARTO：A 標準／B 旧版、EnSite：X 系／旧世代、OPAL：2 面／2 面＋ログ）。既定は下表の★。
- チュートリアル・イベントモード・臨床リハーサルモード（Phase 8）は、どの Layout の上でも同じ手順で動くこと（Layout に依存するセレクタを e2e から排除する）。

## 1. CARTO 風（`docs/wireframes/CARTO_layout_wireframe.png`）

| 区画 | 内容 | 既存部品 |
|---|---|---|
| 上 | 細いメニューバー（文字のみ）＋作業タブ **Mapping／Ablation／Verification**（選択中は橙 `#d9772b`）＋ルーティング表示 | 新規（タブは Phase 8 の「持ち場」切替に対応） |
| 左の細列 | 発生装置の数値の **縦帯グラフ**（出力・温度・インピーダンス・接触圧）、**接触圧ダイヤル**（数値大）、取得点カウンタ、ツールアイコン | AblationConsole の数値を再配置 |
| 中央 | 黒地の大画面。左上にマップ名、上中央に「顔」の向きアイコン、右上に Bi カラーバー（0.05–0.50 mV、赤→紫）と Tag.Idx（淡赤→赤）、右にズームスライダ、右下に心臓アイコンと視点ボタン **AP PA LAO RAO LL RL INF SUP**、左下に円形ツール。表示タイプ A★では 1 面、必要時に Bi／LAT の 2 面分割 | Scene／MapControls |
| 右 | アイコン縦列＋数値ボックス（**CL／LAT／Bi／μBi／Imp**）＋リアルタイム EGM（200 mm/s、黄・白・緑の細線） | EgmPanel（短い窓、ライブ） |
| 下 | EGM レビュー（100 mm/s、左にチャンネル名、時刻目盛、選択拍の青帯、LAT 注釈の黄点）。最下段に凡例と数値（CL・LAT・Bi・Imp・g） | EgmPanel（長い窓、キャリパー） |
| 通電中 | マップ下部に半透明の数値帯 **Sec／Power／Temp／Imp／Force／Stability**（黄字） | AblationConsole のオーバーレイ版 |
| 病変 | 球形タグ。指標（AI 風）の到達度で淡赤→濃赤。既定サイズは現状より大きめ | LesionMarkers |
| カテーテル | CS：ベージュの節のある管、ABL：先端が緑、環状：白いビーズ | CatheterModel の色設定 |
| 表示タイプ B | 左に ECG の縦帯、中央にマップ、右上にタイムライン波形、右下に取得点の表（点番号・LAT・Bi・部位）。枠は明るめの灰 | 同じ部品の再配置 |

配色：地は黒、枠 `#2b2d30` 前後の無彩色、強調は橙、数値は黄か白。

## 2. EnSite 風（`docs/wireframes/EnSite_layout_wireframe.png`）

既定は **EnSite X 系**★（旧世代は表示タイプで切替。伊藤先生の指定があれば入れ替える）。

| 区画 | 内容 | 既存部品 |
|---|---|---|
| 上中央 | 工程順の作業タブ **Setup → Model → Mapping → Therapy → Review**（選択中は琥珀 `#d9892b`）。細いメニューバー | 新規（Phase 8 の手順と対応：Setup=準備／Model=ジオメトリー／Mapping=マップ／Therapy=通電／Review=確認） |
| 左端 | ツールアイコンの細列＋**縦長カラーバー**（LAT：紫＝遅→白＝早、ms 目盛）＋呼吸ゲージ（緑枠） | MapControls のカラーバーを縦に |
| 中央 | 黒〜濃紺の地。左上に症例名＋マップ名の小箱、右上に **胴体アイコン**、2 視点横並び（PA／LAO）が標準。X 系は左上に接触圧の小ダイヤル（g）と数値ボックス、Score／CL／LAT 箱 | Scene×2 |
| 右 | **設定パネル**：Settings／Points／Model タブ、チェックボックス、スライダ（Projection、Interior/Exterior）、点の一覧表、Compute／Apply、「Points: used / total」 | MapControls＋取得点リスト |
| 下 | 波形ウィンドウ（Traces）：左に信号一覧、時間軸は ms、50 mm/sec、CS は黄、ECG は白、右下に時刻 | EgmPanel |
| 最下段 | 旧世代：茶色の状態バー。X 系：炭色の細い帯 | 新規 |
| 病変 | 小さめの赤球（AutoMark 風） | LesionMarkers |
| カテーテル | CS：**黄と黒の縞**、ABL：白〜水色の軸で先端が緑、グリッド型は細い白の格子 | CatheterModel の色設定 |

配色：枠は青灰 `#2f3a47` 前後（X 系は炭色 `#23262b`）、強調は琥珀、カラーバーは紫→白。

## 3. OPAL HDx 風（`docs/wireframes/OPAL_HDx_layout_wireframe.png`）

| 区画 | 内容 | 既存部品 |
|---|---|---|
| 上 | **明るい灰色**の帯。左端に **CL と BPM を大きく常時表示**、Study／Map／Ablation（琥珀）の切替、マップ名・New Map・投影距離・取得モード（EGM／Anat）、右端に時刻 | 新規 |
| 左 1/4 | **拍受け入れ（Beat Acceptance）パネル**：横の LAT カラーバー、黒地の波形（基準 V・R、多極の各チャンネルを色分け、CS は緑）、選択拍の緑帯、SKYLINE（山形）、受け入れ基準の緑バー（CL／ΔR／RSP）、Freeze、AutoTag／Farawave タブ、タグ一覧、最下段に **Reject（灰）／Accept（緑）** | EgmPanel の短い窓＋新規 |
| 中央〜右 | 黒地のマップ **2 面**★（Live／Review タブ、B.Time）。各面の上に **円形 LAT ダイヤル**（リングの色相、中央に周期長と上下限 ms）。左下に青い胴体アイコンと縦並びの視点 **Auto/INF/SUP/RL/LL/RAO/LAO/PA/AP**、右下に Time／Volume／Beats／EGMs、右端に赤い縦タブ | Scene×2、新規ダイヤル |
| 下 | 細い灰色の帯（Beat Metrics／Sweep Graph／Study Log）。表示タイプ「2 面＋ログ」では 12 誘導 ECG 帯と Study Log の表、右端に第 2 の波形列 | 新規 |
| 病変 | 赤い小球（AutoTag 風）。局所インピーダンス低下量をタグの色に | LesionMarkers |
| カテーテル | 多極（バスケット・PFA）は **色分けされたスプライン**、周囲に黄色いハイライト。CS は白〜灰 | CatheterModel |
| マップの質感 | 高密度で色境界が細かく、白い等時線を重ねる（等時線間隔は設定値） | Scene に等時線の描画を追加 |

配色：枠は明るい灰〜銀 `#d9dcdf` 前後（3 社で唯一の明色枠）、強調は青（選択）・緑（Accept）・琥珀（Ablation）。

## 4. 共通の実装ルール

- `SystemTheme` に `layout: 'carto' | 'ensite' | 'opal'` と `layoutVariants`（表示タイプの一覧と既定）を追加。UI の `if (system === …)` 禁止は維持し、分岐は Layout の選択 1 か所だけ。
- 用語は既存の `theme.terms` を使い、各 Layout の見出し・タブ名もそこから引く（新しい用語は `terms` に追加）。
- 各 Layout は 1280×800 と 1920×1080 で崩れないこと。EGM のチャンネル順・速度・ゲインの意味は 3 社で同じ（見た目だけ変わる）。
- e2e：3 Layout × 4 症例で「誘発 → 通電 → 停止」が同じ台本（`e2e/helpers.ts` の `__ep` API）で通ること。画面要素は `data-testid` で引く。
- デモ動画台本（`record-demo.mjs`／`record-pvi.mjs`）が 3 Layout で動くこと。

## 5. 進め方

1. 共通の slot 化（部品を Layout から配置できる形にする）＋ CARTO 風 Layout A → 動画で確認
2. EnSite 風（X 系）→ 動画で確認
3. OPAL HDx 風（2 面）→ 動画で確認
4. 表示タイプ（CARTO B、EnSite 旧世代、OPAL 2 面＋ログ）
5. 設計書 §8・§12 を更新。LIMITATIONS に「配置と配色の印象のみ。アイコン・フォント・アルゴリズムは再現しない」を追記

各段階の前に実装計画を提示し、承認を得てから書き始めること。ワイヤーフレームと食い違う判断が必要になったら質問すること。
