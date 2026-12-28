# 🎄 Christmas Memory Tree

> 一个基于 React、Three.js 与 MediaPipe 的交互式 3D 圣诞回忆画廊。

成百上千个发光粒子、彩灯、礼物和拍立得照片共同组成一棵鎏金风格的圣诞树。支持手势聚合/散开、照片放大与留言、本地背景音乐以及圣诞贺卡导出。

![Christmas Memory Tree Preview](public/preview.jpg)

## ✨ 功能特性

- **3D 照片圣诞树**：60 张照片以拍立得卡片形式分布在树冠上，搭配螺旋灯带、礼物、展台、树干和树叶。
- **手势控制**：通过摄像头识别张开手掌、握拳和手掌移动，控制粒子散开、聚合与视角旋转。
- **照片详情与留言**：点击 3D 照片打开灯箱，可切换上一张/下一张，并保存标题、日期和留言到浏览器 `localStorage`。
- **本地背景音乐**：放入合法拥有的音频文件后即可循环播放；未提供音频时使用内置合成旋律。
- **圣诞贺卡导出**：将当前 3D 画面、祝福文案和日期合成为 1200×1600 的 PNG 贺卡并下载。
- **玻璃拟态 UI**：适配桌面端与移动端，包含标题、数据面板、操作提示和响应式控制按钮。

## 🛠️ 技术栈

- React 18 + TypeScript + Vite
- Three.js / React Three Fiber / React Three Drei
- React Three Postprocessing
- MediaPipe Tasks Vision
- Web Audio API
- Canvas 2D 贺卡合成

## 🚀 本地运行

### 环境要求

- Node.js 18 或更高版本
- 现代浏览器（建议使用 Chrome / Edge）
- 使用手势功能时需要允许摄像头权限

### 安装依赖

```bash
npm install
```

### 启动开发服务器

```bash
npm run dev
```

打开终端输出的地址，通常为：

```text
http://127.0.0.1:5173/
```

### 生产构建

```bash
npm run build
npm run preview
```

## 🖼️ 替换照片

将照片放入 `public/photos/`，命名为：

```text
1.jpg, 2.jpg, 3.jpg, ...
```

当前项目配置为 60 张。若修改照片数量，请同步调整 `src/App.tsx` 中的：

```ts
const TOTAL_NUMBERED_PHOTOS = 60;
```

建议使用正方形或 4:3 图片，并控制单张图片体积以获得更流畅的加载体验。

## 🎵 添加背景音乐

由于版权原因，仓库不包含《Lonely Christmas》音频文件。请将你合法拥有的音频放到：

```text
public/music/lonely-christmas.mp3
```

也支持以下扩展名：`.m4a`、`.flac`、`.wav`、`.ogg`。刷新页面后点击“音乐”按钮即可播放。

## 🖐️ 手势操作

| 手势 | 效果 |
| --- | --- |
| 🖐 张开手掌 | 散开为粒子和照片 |
| ✊ 握拳 | 聚合成圣诞树 |
| 👋 左右移动手掌 | 水平旋转视角 |
| 👋 上下移动手掌 | 调整俯仰视角 |

手势识别在本地浏览器中运行。若摄像头被其他程序占用，请关闭会议、相机或其他占用摄像头的应用后重试。

## 📁 目录说明

```text
public/
├── photos/          # 1.jpg - 60.jpg 照片资源
├── models/          # MediaPipe 手势模型
├── mediapipe/       # MediaPipe WASM 运行文件
└── music/           # 本地音乐（音频文件不纳入 Git）
src/
├── App.tsx          # 3D 场景、交互、音乐、留言和贺卡逻辑
├── App.css          # 界面样式与响应式布局
└── main.tsx         # React 入口
```

## 📄 License

MIT License

## Merry Christmas 🎄✨
