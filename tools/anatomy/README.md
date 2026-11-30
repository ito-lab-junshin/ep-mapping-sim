# 実形状の解剖モデルの作り方

`public/models/ct_average.glb`・`ct_average.labels.json` は、次の順に作った（出典・ライセンス・加工は docs/ASSETS.md）。
Python は numpy・scipy・scikit-image を使う。

```bash
# 0. データ（CC BY 4.0）：https://zenodo.org/records/4593739 の average.tar.gz を展開して average.vtk を得る
python3 01_parse_vtk.py average.vtk avg.npz              # ASCII の VTK（四面体・組織ラベル）を読む
python3 02_cavity_surface.py avg.npz surf.npz            # 0.6 mm の格子に塗り、左房・右房の内腔の表面を作る（座標をアプリの向きへ）
python3 03_openings.py surf.npz biatrial.json            # 弁・静脈の口を穴にし、CS 口を開ける（LA 5・RA 4 の開口）
npx tsx 04_to_glb.ts biatrial.json ct_average.glb ct_average.labels.json   # GLB とラベル JSON（左心耳の口）。読み込みを確かめる
```

組織ラベル（Rodero ら 2021 の説明）：1 LV、2 RV、3 LA、4 RA の心筋、5 大動脈、6 肺動脈、7 僧帽弁の面、8 三尖弁の面、9 大動脈弁、
10 肺動脈弁、11 左心耳の口、12 LSPV・13 LIPV・14 RIPV・15 RSPV・16 SVC・17 IVC の口、18〜24 それぞれの縁。
