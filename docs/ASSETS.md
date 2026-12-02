# 外部アセットの記録

公開されている解剖モデルなど、外部のファイルを使うときは、ここに出典・ライセンス・加工の内容を記録する（docs/DESIGN.md §9.1）。

| ファイル | 出典 | ライセンス | 加工 | 追加日 |
|---|---|---|---|---|
| `public/models/ct_average.glb`・`ct_average.labels.json` | Rodero C, Strocchi M, Marciniak M, ほか. Linking statistical shape models and simulated function in the healthy adult human heart. PLoS Comput Biol 2021;17(4):e1008851。データ：Virtual cohort of extreme and average four-chamber heart meshes from statistical shape model（Zenodo、doi:10.5281/zenodo.4593739）の `average.tar.gz`（健康成人 20 例の CT から作った統計的形状モデルの平均の形、四面体メッシュ） | CC BY 4.0（Zenodo の記録で確認） | 四面体を 0.6 mm の格子に塗り、外とつながらない空洞のうち左房・右房の心筋（ラベル 3・4）に接するものを心房の内腔とし、ぼかした等値面（約 1.8 mm 間隔）を心房の表面にした。弁の面（7・8）と PV・SVC・IVC の口の面（12〜17）に接する所を穴にし、CS 口（データにない）は、三尖弁輪の口と IVC の口の中心を結ぶ線の三尖弁輪から 38 % の点を中隔側（+x）へ 15 mm ずらした所に、半径 4 mm の穴を開けた（三尖弁輪・IVC の縁とつながらない位置）。左心耳はデータで口（11）から先が除かれているため口で閉じ、閉じた面の頂点を `laa` とラベルした。座標はアプリの向き（IVC → SVC を頭側、RA → LA を左）にそろえ、LA の中心を (24, 2, −8) mm に移した。その他の領域は形から半自動で推定（`gltf/estimate.ts`）。作り方は `tools/anatomy/` | 2026-11-30 |

## 現在の解剖モデル

- パラメトリック形状（`src/core/geometry/parametric`）：数式で生成したもので、外部のアセットは使っていない
- 実形状（試験版）：上の表の CT 由来の平均の形。「3D 表示」の「解剖モデル」で切り替える（`src/core/geometry/realAnatomy.ts`）。AVNRT・WPW（4 部位）・心房頻拍・AF（PV トリガー・持続性）・通常型 AFL（反時計回り・時計回り。右房を重心から 1.35 倍に拡大した形 `REAL_AFL_RA`）・AF（SVC トリガー。SVC の口から管を 16 mm 延ばした形 `REAL_SVC_EXTENSION`。このデータの SVC は心房のすぐ上で切られていて領域が約 6 mm しかない）で誘発・標準の通電・根治判定を確かめた。全症例に対応
- 候補として確かめたほかのデータ（未使用）：Strocchi M ら 2020（PLoS One、心不全 24 例の 4 腔、Zenodo doi:10.5281/zenodo.3890034、CC BY 4.0、1 例 約 1 GB）、BodyParts3D（DBCLS、CC BY 4.0）

## glTF のモデルを用意するときの決まり

- 座標系：+x = 患者の左、+y = 頭側、+z = 前方（アプリと同じ）。単位はメートル（glTF の規約）か mm（ラベル JSON の `unit`）
- LA と RA を別のメッシュにし、名前を `LA`・`RA` にする（またはラベル JSON の `chambers` で指定）
- 弁輪・PV・大静脈・CS 口は穴として切り抜く（LA は僧帽弁輪と 4 本の PV の 5 つ、RA は三尖弁輪・SVC・IVC・CS 口の 4 つ）
- 出発点：`npm run export-gltf -- normal 出力.glb 出力.labels.json` でパラメトリックモデルを書き出せる
