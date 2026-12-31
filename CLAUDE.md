# CLAUDE.md — Claude Code への指示

このリポジトリは「不整脈アブレーション 3D マッピング教育シミュレータ」。
仕様の正本は `docs/DESIGN.md`。迷ったら設計書を読み、設計書にない判断は**憶測で進めずユーザー（伊藤先生）に質問する**こと。

## 役割

あなたは不整脈専門医であり、同時にフロントエンド実装者である。電気生理の内容が設計書と矛盾する、または臨床的に不自然だと思ったら、実装前に指摘する。

## コマンド

```bash
npm install
npm run dev      # http://localhost:5173
npm run test     # vitest（src/core の単体テスト）
npm run lint     # tsc --noEmit（src と e2e）
npm run e2e      # ビルドして Playwright の E2E（e2e/、約 3 分。URL に ?e2e=1 で window.__ep）
npm run build    # tsc -b && vite build
npm run batch -- 条件.json 結果.csv   # 研究用の一括実行（docs/RESEARCH.md）
npm run export-gltf -- normal 出力.glb 出力.labels.json   # パラメトリックモデルを glTF に書き出す
```

変更のたびに `npm run lint && npm run test` を通してからコミットする。画面の操作の流れに関わる変更では `npm run e2e` も通す。

## 構成とルール

- `src/core/**` — UI 非依存の純 TypeScript。React / Three.js を import しない。必ず単体テストを添える。
- `src/systems/index.ts` — 3 システムの差（配色・用語・機能フラグ）はここだけに書く。UI で `if (system === 'carto')` は禁止。`theme.features.xxx` / `theme.terms.xxx` を使う。
- `src/three/**` — react-three-fiber。重い計算は core に置き、ここでは描画だけ。
- `src/ui/**` — React コンポーネント。文言は日本語、専門用語は実機慣習に合わせ英語併記。
- `src/layouts/**` — 各社風の画面構成（部品の配置だけ）。部品は `src/ui` の共通のものを置く。新しいレイアウトは `LAYOUTS` に登録し、仕様は `docs/SYSTEM_LAYOUTS.md`。
- 単位は mm と ms。数値と単位の間は半角スペース（例：`250 ms`）。
- 型を変えたら `docs/DESIGN.md §3` も更新する。
- 商標（CARTO / EnSite / OPAL HDx）は必ず「〜風」と表記し、免責を消さない。

## 作業の進め方

1. `docs/DESIGN.md §12` の Phase 順に進める。1 Phase を 1 つの PR（またはコミット群）にする。
2. 各 Phase の最初に、実装計画（触るファイル・追加する型・テスト項目）を箇条書きで提示し、承認を得てから書き始める。
3. 電気生理パラメータ（伝導速度・ERP・病変径など）を新たに置くときは、設計書 §4.2 / §7 の表に追記し「教育用近似」であることをコメントに残す。
4. 完了した Phase は `docs/DESIGN.md §12` の表に ✅ を付ける。

## 現在の状態

- Phase 0 完了：雛形・CI（GitHub Pages）・設計書・楕円体メッシュ上のセルオートマトン・テーマ切り替え。
- Phase 1 完了：φ モデルの EGM（`src/core/egm`）、房室伝導（`src/core/conduction`）、体表 ECG（`src/core/ecg`、1・3 誘導、T 波あり）、`SimulationEngine`（`src/core/sim`）、EGM パネル（スイープ・ゲイン・フリーズ・キャリパー）、スライダーによるカテーテル配置。
- Phase 2 完了：パラメトリック両心房メッシュ（`src/core/geometry/parametric`、寸法は `dimensions.ts` の normal／afRemodeled）、領域ラベル（`regions.ts`）、心房間の連結、`ChamberLoader`・`MeshQuery`、カテーテル配置（経路：CS・His・HRA、自由：ABL・環状・多極、`src/core/catheter`）、3D 上のクリック・ドラッグ・ホイール操作。クライオバルーン・PFA の配置は Phase 5。
- Phase 2 の追補：セルオートマトンをイベント駆動＋三角形更新にして数値誤差を 5 % 以内に修正。一般心房筋 1.0 mm/ms（P 波幅 < 120 ms）。異方性伝導（`fiber` / `cvLongitudinal`）と連結ごとの伝導速度の仕組みを追加（洞調律では優先伝導路なし。分界稜の異方性は Phase 4 の AFL で設定）。
- Phase 3 完了：マッピング（`src/core/mapping`：点の取得・LAT/電位の注釈・方向非依存 EGM・補間・色・伝播再生・WOI の規則）、マップ表示（LAT／ボルテージ／伝播アニメーション）、カラーバー、取得点、マップの設定、テーマの用語・色・取得点の印の完全対応。
- Phase 4 完了：刺激伝導系（`src/core/conduction`：2 経路の房室結節・His・心室・副伝導路）、刺激装置と刺激プロトコル（`src/core/pacing`）、調律の判定（`src/core/rhythm`）、電気ベクトルの体表 ECG（デルタ波・ペーシング QRS）、4 シナリオ（`src/core/arrhythmia`。AF は PV トリガー、AFL は aflRemodeled、WPW の誘発は CS 遠位）、簡易通電、刺激パネル・根治判定・URL 共有。
- Phase 5 完了：病変モデル（`src/core/ablation`：頂点ごとの貫壁性 = 深さ / 壁厚、1 で遮断）、RF（§7 の式・接触圧・局所インピーダンス・独自の病変指標）、クライオバルーン（閉塞度・隙間・time-to-isolation）、PFA（バスケット／フラワー、2 回で貫壁性）、通電の状態機械（`engine.ablation`、通電の時計 1×/5×/10×）、接合部調律、His 近傍の警告、操作盤・3D のデバイスと病変タグ。簡易通電は UI から外した（テスト用に残す）。
- Phase 6 完了：収集モード（`src/core/geometry/acquisition.ts`、収集した部分だけを表示し未収集は穴）、学習ゴール判定（`src/core/learning`：`LearningGoal`・`GoalTracker`・出来事）、PVI（RF）のチュートリアル（`tutorials.ts`・`TutorialPanel`）、ヘイロー 20 極（AFL で三尖弁輪に置く、旋回方向の設問）、Lasso カテーテル・ヘイローからの刺激（非接触は捕捉しない）。
- Phase 7-1 完了：時計回りの通常型 AFL（別の症例 `afl_cti_cw`、低位外側 RA からのバースト）、AFL（両方向）・AVNRT・WPW のチュートリアル。
- Phase 7-2 完了：12 誘導 ECG（心室の電気ベクトルのモデル、Einthoven の肢誘導、胸部誘導、左側自由壁の副伝導路のデルタ波は V1 陽性・I/aVL 陰性・下壁陽性）。
- Phase 7-3 完了：研究用の拡張口（`src/core/research`：パラメータの上書き、`npm run batch` の一括実行 CSV、症例の状態の JSON。`docs/RESEARCH.md`）。
- Phase 7-4 完了：glTF ローダ（`src/core/geometry/gltf`：GLB／.gltf の読み書き、ラベル JSON、形からの半自動推定＋JSON の上書き、往復テスト、`npm run export-gltf`）。公開モデルの選定は別途。
- Phase 7 完了（7-5 を除く）：胸部誘導の近接補正（`PROXIMITY_GAIN`：QRS・T 波に誘導ごとの正の係数、教育用の経験的補正）を追加。画面からの glTF 読み込みは公開モデルが決まってから。
- 免責（§14）の要約を操作パネルに常に表示し、「このシミュレータについて」で全文・商標・既知の限界（LIMITATIONS.md をビルド時に取り込み）を開く（`src/ui/AboutPanel.tsx`）。
- Phase 7 の追補：心室刺激での房室結節の逆行伝導（VA 約 130 ms・逆行性 Wenckebach）。副伝導路の部位 4 か所（`src/core/arrhythmia/wpw.ts`：左側自由壁・右側自由壁・後中隔・前中隔、`CaseOptions.apSite`、部位ごとの心室内伝導・デルタ波の向き `DELTA_VECTORS`・誘発部位、部位を伏せる設問 `apHidden`、URL の `ap`・`aphide`、一括実行の `optionSweep`）。
- AF の課題：AF-1 計算の高速化（EGM の膜電位を波面の近くだけで計算、結果は不変）。AF-2 SVC トリガー（`CaseOptions.afType`＝`pv`／`pvSvc`、`src/core/arrhythmia/svc.ts`、SVC 隔離・洞結節／右横隔神経の注意、URL の `aftype`）。AF-3 持続性 AF（`persistent`、`src/core/arrhythmia/persistent.ts`：天蓋の低電位領域に固定した旋回と細動様伝導）。
- 浮腫・再伝導：`LesionField` に浮腫（可逆的な傷害）と処置の時計、待機（10・20・30 分）とアデノシン負荷、根治判定・学習ゴール・全チュートリアルに再伝導の確認、一括実行に待機後の結果。
- 品質固め：Playwright の E2E（`e2e/`、27 本、`npm run e2e`、CI は `e2e.yml`）とチュートリアルの通し操作。見つかった不具合（症例の作り直し後に古いエンジンが進む、ABL で点が取れない、AFL の両方向性ブロックと WPW のデルタ波消失の判定の抜け、表示の崩れ）を直し、`docs/QA_LOG.md` に記録。QA の回答を反映（遅伝導路の領域：60 % で離断・20 % で修飾、副伝導路は付着部の 1 点で途絶、頻拍中の通電は禁止せず症例ごとに案内）。アデノシン負荷で房室結節を 6 秒止め、AVNRT・AVRT を停止できる。QA の使い勝手（所見 6〜8・11・12）：設問の正解を達成した行に残す、チュートリアルの「前の手順 ✓」、手順 1 は「この症例で始める」で完了、3D の視点のプリセット（AP・PA・LAO・RAO・LL・RL・上、`src/state/viewPresets.ts`）、「隙間のヒント」（`pvGaps`、既定オフ、教育用の補助。PVI のチュートリアルと AF の通電の欄から）。
- Phase 6 の拡張：PVI（クライオバルーン・PFA）・AF（SVC トリガー）・持続性 AF のチュートリアル（形の収集なし、既定の形で始める。SVC・持続性は PVI を 1 手順でエネルギー自由、`Tutorial.caseOptions` で AF の型）、AFL・AVNRT（RA）・WPW（LA）のチュートリアルに任意の「収集モードで形を作る」（`TutorialContext.ui.coveragePct` は LA・RA）、隙間のヒントを症例の `gapHints` に一般化（AF の PV・SVC（pvSvc）・AFL の CTI の線、`src/core/arrhythmia/gaps.ts`・`GapHintPanel`）。
- 電気生理の範囲の拡張 4-A：para-Hisian 刺激（`src/core/pacing/paraHisian.ts`・`ParaHisianPanel`、刺激部位 `PARA_HIS_HIGH`／`PARA_HIS_LOW`、AVNRT・WPW の学習ゴール `para-hisian`）。4-B：エントレインメント（`src/core/pacing/entrainment.ts`・`EntrainmentPanel`、頻拍中に RV から頻拍周期 − 20 ms で 20 拍、PPI − TCL・SA − VA と Michaud らの目安を並べる、学習ゴール `entrainment`）と、そのための逆行伝導の作り直し（心室刺激の逆行と回路の逆行を同じ経路の状態で扱う）。AVNRT・WPW のチュートリアルに、para-Hisian 刺激とエントレインメントの任意の手順。心房頻拍の症例（`at`、`src/core/arrhythmia/at.ts`：分界稜の巣、外からの興奮でリセットされる巣 `addResettableFocus`、チュートリアル、エントレインメントの 3 択と V-A-A-V）。
- 解剖をリアルにする（先生と決定：C → A）：C-1 表示だけ（`src/core/geometry/displayMesh.ts`、表面：リアル／シンプル、既定はリアルのマットなグレー）。C-2 は飾りの血管（`vesselDecor.ts`：PV の枝・SVC・IVC・CS、表示だけ）。計算用の形（左心耳の分葉）を変えると持続性 AF の天蓋の位置と glTF の往復が変わったので戻した（計算用の形は変えない）。A（実形状、試験版）：Rodero ら 2021 の健康成人 20 例の CT の平均の形（CC BY 4.0、docs/ASSETS.md、`public/models/ct_average.*`、作り方は `tools/anatomy/`）。「解剖モデル」で切り替え（`realAnatomy.ts`、URL の `anat=ct`）。PV の推定は曲がった管なら測地距離（`pvGeodesic.ts`）、PVI の輪は PV の領域と LA 本体の境目。AVNRT・WPW・心房頻拍・AF（PV・持続性）・通常型 AFL（反時計回り・時計回り、右房を 1.35 倍にした形 `REAL_AFL_RA`、CTI の線は跳ぶときだけ表面の最短経路、低位外側 RA は CTI の両端から 25・22 mm `LOW_LATERAL_RA_CTI_MM`）は確認済み。AF（SVC トリガー）は SVC を 16 mm 延ばした形 `REAL_SVC_EXTENSION`・SVC の長さは領域から測る `svcLengthMm`・大静脈の領域は 24 mm まで・隔離の輪は SVC と右房本体の境目。全症例が実形状に対応（症例ごとの形は `realAnatomyVariant`）。実形状でチュートリアル 10 本を通した（`E2E_ANAT=ct npm run e2e`、QA_LOG の所見 32〜39）：実形状のクライオ・PFA は PV の領域の境目に沿った帯、PV の口はスリーブの付け根の輪の重心、持続性 AF は左房を 1.3 倍にした形 `REAL_PERSISTENT_LA`、CS の通り道を表面に沿わせる、基準の拍のしきい値は付近の最大、通電の時計が通電時間を越えない。
- Phase 7-5 の準備：レビュアー向けの資料 `docs/REVIEW_GUIDE.md`（開き方・コース・症例ごとの問い Q-A1〜Q-H4・指摘の様式と重要度 1〜3）と `docs/REVIEW_LOG.md` の様式（ID `R-<レビュアー>-<連番>`・問い・重要度・先生の優先度・状態）。
- Phase 9-1 完了：各社風の画面構成の仕組み（`docs/SYSTEM_LAYOUTS.md`、絵は `docs/wireframes/`）。`SystemTheme.layout`、`src/layouts/index.tsx`（`LAYOUTS`・`useLayout`、classic は従来の 3 区画）、操作パネルの部品化（`src/ui/sections.tsx`）、`EgmPanel` の小型表示（`compact`・`sweep`・`groups`）。CARTO 風（`src/layouts/carto/`：メニューバー＋タブ Setup／Mapping／Ablation／Verification、左の `RfStrip`、右の `NumbersBox`＋リアルタイム EGM＋タブの中身、下の EGM レビュー、通電中の `AblationOverlay`、チュートリアルの手順の対象でタブを自動切替）。設定「画面構成：クラシック」（`layoutOverride`、URL `layout=classic`）と URL `system=`。E2E は `helpers.open` が `layout=classic` を付け、各社風は `e2e/layouts.spec.ts`。実機に寄せる追補：操作の欄はマップ上の小窓（ダイアログ）、右列はリアルタイム EGM 主体、マップ上の HUD（`MapHud`：マップ名・顔・横長カラーバー・Tag.Idx）、下の Timeline／Points（`PointsTable`）切替、初期表示は LAT マップ・CARTO 風の noData は明るい灰色、`SystemTheme.lesionTag`（大きめの球を到達度で淡赤 → 赤）、`EgmPanel` の `background`、全レイアウト共通のカテーテルの軸（`CatheterShaft`、表示だけ）。
- Phase 9-2 完了：EnSite X 風（`src/layouts/ensite/`、先生提供の実機写真に合わせた）。黒いメニューバー＋ブロンズ色の帯、左端の縦長カラーバー（上が遅い＝紫・下が早い＝白）、2 視点（`Scene` の `secondary`＝LAO 固定・エンジンは進めない、`ViewControls` の `fixed`）、胴体と緑の鉤括弧、通電中の赤枠の数値帯、CL／Force／LAT／Bi の箱、右端の縦書きタブ（Setup／Model／Map／Points／Lesions／Review）で設定パネルを開閉、Traces、最下段のブロンズの帯に REF と CL。通電の表示（先生提供の実機の通電画面）：ブロンズの帯に発生装置の色つきの箱（W 緑・Ω 橙・g 青・s 灰、待機中も出す）、視点の下に通電のタイマー（通電・Index・貫壁性・タグ数）と Imp（黄）・Force（白）の時間グラフ（`src/layouts/shared/AblationGraph.tsx`、60 秒の窓、通電ごとに描き直し）。共通部品は `src/layouts/shared/`（`useLive`・`PointsTable`・`SecondView`＝2 面目の 3D で自分の視点ボタンを持ち、マウスでも回せる。CARTO 風は「2 面」ボタン、EnSite 風は「1 面にする／2 面にする」）。`.panel` の子要素の見た目は `.carto-work` にも効く（`styles.css`）。注意：各社風の小窓・設定パネルに `panel` クラスを付けない（`.panel` は従来の 3 区画のグリッド位置を持つ）。
- Phase 9-3 完了：OPAL HDx 風（`src/layouts/opal/`、先生提供の新しい OPAL HDx の暗い画面に合わせた）。上の帯に CL の大きな数字・Study／Map／Ablation（琥珀）／Review・発生装置の箱、左の拍受け入れパネル（横カラーバー・波形・基準／WOI／CL・自動取得・Reject／Accept＝`acquireNow`）、2 面（View 2 は PA 初期）、面ごとの見出し・小さな縦カラーバー・LAT の円形ダイヤル・青い胴体・Time／Beats／EGMs、通電中の帯（DirectSense 風・低下・貫壁性・`AblationGraph` は `showForce={theme.features.contactForce}`）、設定パネル、Resp の欄＋波形。テーマ：暗い枠・琥珀・桃色のタグ・灰色の noData。
- Phase 8-A 完了：ガイド付き練習（`docs/DESIGN.md` §11.3）。`src/core/learning/guide.ts`（手順ごとの操作の 1 行 `action`・光らせる操作 `spots`・進捗 `progress`・壁の目安 `wallHint`、`guideOf` が既定を補う）、UI の `data-spot`（選択肢・ボタン・カテーテル・3D・EGM）と `.spot-target`、`Adv`（詳しい設定の折りたたみ、`src/ui/sections.tsx`）、`GuideBar.tsx`（操作の 1 行・進捗バー・画面の上の固定の帯・✓・2 音）、store の `guided`・`guideSound`・`targetHint`。通電の目標の点線（`targets.ts`・`src/three/TargetMarkers.tsx`、PV の輪・CTI の線・SVC の輪・天蓋の線、手順に入ると `guide.view` で視点も合わせる）。カテーテルの選択中も背景のドラッグ・ホイール・＋／− で視点を動かせる（`ChamberMesh` が心房の上の操作だけ OrbitControls に届く前に止める）。PVI（RF）の目標は拡大隔離（`wacaRingPoints`、同側 2 本を囲む線。隔離の判定の本体は口の縁から `ANTRUM_BODY_MM` より外）で、手順は「左側／右側の PV を拡大隔離する」。通電音（`AblationSound`、RF は連続音）。手順の題名は ep-doctor.js（アーティファクト）が読むので、変えたら医師のせりふ（doc-ep.js）も合わせる。新しい手順を足すときは `guide` を書き、`data-spot` の印は `guide.test.ts` の一覧に合わせる。
- 次は **Phase 9-4（表示タイプの派生：CARTO の B 型、EnSite の旧世代（Precision 風：各面の脇の小さな縦カラーバー・下の Zoom タイムライン）、OPAL の 2 面＋ログ／旧 Rhythmia の明るい枠）**。実形状（`E2E_ANAT=ct`）での各社風の通し確認も残る。Phase 7-5（専門家レビューの反映）は指摘を受けてから `docs/REVIEW_LOG.md` に記録し、優先順位を先生に確認して対応。

## 決定済み事項（再確認不要）

- 解剖メッシュ：まずパラメトリック自作（設計書 §9.1）。画面からの glTF 読み込みは公開モデルが決まった時点で加える。glTF ローダは Phase 7 で実装済み：領域ラベルは別の JSON（頂点 index → 領域名）、形からの半自動推定＋JSON で手動上書き。動作確認はパラメトリックの往復テスト。公開モデルの選定は別途。
- 解剖寸法：AF シナリオは afRemodeled、それ以外は normal。三尖弁輪・IVC の向きは元のまま（CTI 20〜40 mm）。IVC の領域は RA との接合部の輪（CTI の「IVC 口」の目印と同じ）から外側（全寸法セット。口まで引いた CTI の線の端を粗動が回り込まないように、先生と決定）。
- AFL の粗動波の極性：AFL の症例だけ心房間の連結を差し替える（Bachmann 束・CS 筋束（LA 下部の中央）を 5 ms、卵円窩縁なし。`AFL_SUBSTRATE.interatrialCrossingMs`・`aflBridges`）。洞調律の症例の連結は変えない。反時計回りは下壁誘導で陰性優位、時計回りは II が陽性寄り。V1 の陽性（反時計回り）と時計回りの III・aVF の陽性は未再現。
- 伝導：一般心房筋 1.0 mm/ms、洞調律では優先伝導路なし。AFL の基質は RA 0.6 mm/ms（拡大した RA）。ボルテージ閾値の既定は 0.1 mV・0.5 mV（慣用値・出典未確認）。
- マップ：カテーテルで取得した点からの補間。補間の到達距離（fill threshold 相当）は UI で変更可能。方向非依存 EGM は Phase 3、接触圧・局所インピーダンスは Phase 5。出典を一次資料で確認できない値は「仮定値（教育用近似）」と書き、推測で出典名を書かない。
- 体表 ECG：誘導数を 1／3／12 から選択可能（12 誘導は Phase 7 で実装済み）。QRS の形は拍の種類ごとの典型的な形。副伝導路の部位（4 か所）はデルタ波の典型的な極性（I・aVL・下壁・V1・移行帯）だけを扱い、精密な局在アルゴリズムは対象外。胸部誘導は近接補正（教育用の経験的補正、係数は `PROXIMITY_GAIN` の 1 か所）で正常洞調律の V2〜V4 の R 波 1〜2 mV・移行帯 V3〜V4 に合わせる。極性は変えない。心房成分（P 波・粗動波）は 40 Hz・2 段の低域通過フィルタ（`ATRIAL_ECG_FILTER_HZ`、メッシュの離散化によるギザギザを除く。先生と決定）。
- 刺激プロトコル：教科書的既定値（S1 600 ms × 8、S2 は 10 ms 刻み。設計書 §5.6）。最初の刺激は刺激部位の最後の興奮から最初の間隔（S1・バーストの周期）だけ空ける（先生と決定）。
- para-Hisian 刺激：高出力は His＋心室を捕捉（狭い QRS）、低出力は心室だけ（His に 50 ms 後に逆行、広い QRS）。副伝導路の心室付着部まで刺激から 前中隔 10・後中隔 25・右側自由壁 50・左側自由壁 70 ms（仮定値、中隔は短く側壁は長い。先生と決定）。洞調律を止めて 1 発ずつで S-A を測り、判定は学習者に任せる。
- VA 伝導：心室刺激で His（40 ms）→ 下部共通路（28 ms）→ 速伝導路を逆行して求心性に心房へ。刺激周期 600 ms で VA 約 130 ms、400 ms で逆行性 Wenckebach。全症例。**例外：AVNRT の症例は速伝導路の逆行が良く（回復 110 ms・減衰 40 ms／60 ms）、300 ms でも 1:1**（先生と決定）。心室・His の ERP 210 ms、副伝導路の逆行の ERP 220 ms（4-B で変更、先生と決定）。逆行の遅伝導路は範囲外。
- エントレインメント：頻拍中に RV から頻拍周期 − 差（既定 20 ms）で 20 拍。目安は「SA−VA > 85 ms・PPI−TCL > 115 ms なら AVNRT（Michaud GF ら、J Am Coll Cardiol 2001;38:1163-7、PMID 11583898。PubMed の抄録で確認、PMC に全文がなく原文は未確認。対象は非典型 AVNRT と中隔副伝導路の AVRT）」を画面に出し、判定は学習者に任せる。中隔の副伝導路の AVRT は刺激で止まることがある（既知の限界として受け入れる、先生と決定）。エントレインメントの心房の時刻は His 部位の心房で測り、刺激は 1.3 周期の観察の後の頻拍の心室に合わせて始める。設問は AVNRT・AVRT・AT の 3 択。
- 心房頻拍（AT）：巣は RA の分界稜の中ほどの 1 か所、周期 370〜390 ms、外からの興奮でリセット、HRA からのバースト（連結期 300 ms 以下で 2 回）で始まる。房室伝導 1:1。アデノシンでは止まらず房室ブロックだけ。逆行伝導は AVNRT と同じく良い（V-A-A-V が出るように）。根治は巣を焼く（先生と決定）。
- AFL の V1 の粗動波（反時計回りで陽性にならない）は保留。
- AF の型：pv（既定・PVI チュートリアル）と pvSvc。SVC は afRemodeled だけ RA から先 20 mm（normal・AFL は 12 mm）、スリーブ・トリガーは PV と同じ値（0.5 mm/ms・ERP 180 ms・周期 150〜250 ms）。SVC 隔離の判定は接合部から 6 mm 以上上のスリーブ。洞結節・右横隔神経（模式の線）の注意は 5 mm。SVC は RF だけ。
- 持続性 AF：低電位領域は天蓋（後壁は PV の間が最大 6.8 mm で入らない。先生と決定）。瘢痕 半径 6 mm → channel 外半径 13 mm（0.25 mm/ms・ERP 160 ms・電位係数 0.08〜0.15）→ 線維化の輪 2.5 mm（出口 6 mm、右向き）。持続性の型だけ心房筋の ERP 150〜240 ms・なめらかさ 2 回。旋回は規則的（約 195 ms）、心房全体は不規則で（持続性の型には PV のトリガーを置かない。トリガーが旋回を約 10 秒で消していたため、先生と決定）、これを「持続性 AF（局所の駆動源と細動様伝導）」として扱う（先生と決定）。根治は channel を横切る通電か領域の隔離。後壁隔離（box）は扱わない。追加の通電は RF だけ。
- 浮腫・再伝導：RF・クライオで病変の範囲は浮腫 1（クライオは冷凍時間に合わせて 1 − exp(−t / 60 s) を掛ける。Time to isolation 約 25 秒、閉塞度による差は小さいのを許容。先生と決定）、縁から 3 mm 外側へ 0、時定数 15 分（処置の時計）、待機の既定 20 分、アデノシン 20 秒。PFA は浮腫なし。焼き足しの効きにくさは同じ部位（前の RF の中心から 2 mm 以内）だけ (1 − 0.5 × 浮腫)。根治判定に「待機・アデノシン負荷で再伝導がない」を全症例で加える。
- 遅伝導路の領域：目印から半径 3.5 mm（表示も同じ）、焼けた割合 60 % 以上で離断、20 % 以上で修飾（ERP +60 ms・エコーなし、jump は残り非誘発）。接合部調律は領域内の通電で出る。副伝導路は付着部のどれか 1 頂点が焼ければ途絶える。アデノシン負荷は房室結節を 6 秒止める（順行・逆行、副伝導路は止めない。AVNRT・AVRT は停止、AFL・AF は心室への伝導だけが途切れる）。頻拍中の通電は禁止しない（AFL は粗動中が標準、AVNRT は洞調律、WPW は洞調律か心房ペーシング中で AVRT 中は注意を表示、PVI は洞調律でも AF 中でも）。
- 副伝導路の部位：左側自由壁（既定・チュートリアル）・右側自由壁・後中隔（右後中隔、CS 口に最も近い三尖弁輪）・前中隔（His から 3 mm 以上、警告は出る）。心室内伝導は 80・70・75・75 ms（VA 95・85・90・90 ms。中隔は 70 ms 未満では頻拍が続かないため）。誘発は左側自由壁 CS 遠位、ほかは HRA。右側・中隔と伏せたときはヘイロー 20 極を置く。部位を伏せると無作為に選び、ECG から部位を答える設問（4 択）を出す。
- 収集モード：収集した部分だけを表示し、未収集は穴（楕円体・凸包からの変形は使わない）。チュートリアルは Phase 6 では PVI（RF）だけ、3 症例の詳細は Phase 7。AFL はヘイロー 20 極で旋回方向を読む。PVI の exit block はLasso カテーテルからの刺激が標準（ABL も選べる）。収集の目安は被覆率 70 %（下げない。設定で変更可）。entrance block は 4 本すべての PV にLasso カテーテルを置き、消失または解離を PV ごとにチェック。時計回りの AFL は別の症例（`afl_cti_cw`）として実装済み。
- 通電：病変の成長だけ倍速（既定 5×）、実効の倍速も表示し、通電時間はシミュレーション時間。壁厚 LA 2・PV 1.5・RA 2・Koch 2 mm、CTI は弁輪側 5 mm → IVC 側 3.5 mm（仮定値）。RF は通電量（出力・接触圧で重みづけ）を積算し、病変は飽和する。病変指標は独自尺度（部位の目標量 = 100 %：30 W・20 g で後壁 約 30 秒・前壁 約 40 秒、臨床経験に基づく教育用近似）で各社の目標値は使わない。指標 100 % で径 6〜8 mm・深さ 3〜4 mm。指標 100 % は貫壁を意味しないため、貫壁性（教育用の推定）を全テーマで別に表示する。目標の区分は LA の後半分（天蓋を除く）と Koch 三角が後壁、LA の前半分・天蓋・RA（CTI を含む）が前壁。合併症は再現せず His 近傍の注意だけ。クライオ・PFA は AF のみ。

## 質問すべきこと（例）

- パラメトリック形状の寸法（PV 口径・LA 径など）を文献値のどれに合わせるか
- 専門家レビューで指摘された内容の優先順位
- 設計書にない電気生理パラメータを新設するとき
