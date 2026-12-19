# Format Preset Alight Motion (dari file asli)
Dibaca dari 28 XML di assets/preset-files/ (AM 3.6.2–5.0.273, ffver 101–106).
- Akar `<scene title width height totalTime(ms) fps bgcolor amver>`.
- `<media uri type>` daftar aset; uri menunjuk file kreator (tidak ikut XML).
- Layer: shape/image/video/text/audio/group dengan startTime/endTime.
- `<effect id>` per layer; `<kf>` keyframe.
- Parser: scripts/convert_am.mjs -> JSON internal v1.
## Laporan dukungan 5 preset awal
| Preset | Ukuran | Durasi | Layer | Efek | Keyframe |
|---|---|---|---|---|---|
| JJ Kece Hold On | 1080x1920 | 11,4 dtk | 30 | 111 | 418 |
| theka 01 | 1080x1080 | 2,0 dtk | 17 | 56 | 108 |
| JJ B5 Rhapdyy | 1920x1080 | 19,8 dtk | 110 | 307 | 620 |
| Anime Melody Psycho | 720x1280 | 21,8 dtk | 48 | 517 | 915 |
| DJ Aku Ikhlas | 1080x1920 | 27,5 dtk | 86 | 325 | 4014 |
Belum didukung: render efek shader AM persis, aset media kreator (diganti foto/video user), font tertanam. Kemiripan 100% tidak dijanjikan.
