# source-color モジュール（issue #33）

TeX ソース側を書き換えて、verbatim／lstlisting ブロック内のソースコードへ
構文要素別の `\textcolor` コマンドを付与する機能です。

## アプローチ

- Settings → Editor →「ソースコード配色」の「既存ソースコードブロックに適用」
  ボタンが、現在開いている `.tex` の既存ブロックを書き換える。
- `verbatim` 系は `lstlisting` に変換し、`lstlisting` は既存の
  `[language=...]` 引数を保持する。
- 各トークンは listings の escape マーカーで囲み、
  `(*@\textcolor[HTML]{色}{トークン}@*)` を挿入する。
- プリアンブルへ `listings`、`xcolor`、`escapeinside={(*@}{@*)}`、
  listings 既定スタイルを無効化する `lstset` を追加する。
- 特殊文字（`% # $ _ & { } \ ^ ~`）は TeX テキストモード用マクロへエスケープする。
- 色付けは PDF 出力でも有効になる。

## issue #33 との対応

| 要件 | 実装 |
| --- | --- |
| 対応パッケージ・環境（verbatim / listings） | `verbatim`, `verbatim*`, `Verbatim`, `boxedverbatim`, `lstlisting` を検出・変換 |
| プログラミング言語の指定・自動判定 | Settings の言語選択、`lstlisting` の `language=…`（優先）、内容からの自動判定 |
| 構文要素に応じた自動色付け | keyword（紫）、type（青）、function（黄土色）、literal（オレンジ）、comment（緑） |
| 構文要素ごとの配色変更 | Settings の各カテゴリ色入力 |
| 配色テーマの一括適用 | 標準／パステル／高コントラスト／暖色テーマで全カテゴリを一括置換 |
| 既存ソースコードブロックへの適用 | 現在の .tex を書き換える明示ボタン。既存ブロックは自動検出 |

## 構成

- `index.mjs` — サーバー側モジュール登録（ルート・DBは持たない）
- `frontend/js/util/source-color.ts` — 環境検出・言語判定・トークン分類・TeX 書き換え・色設定
- `frontend/js/settings/source-color-settings.tsx` — Settings UI＋適用ボタン
- `frontend/js/settings/source-color-settings-section.tsx` — Settings modal の Editor タブ用フック
- `app/test/source-color.test.mjs` — 純粋関数・TeX書き換えの Node 24 テスト

## 登録箇所

- `services/web/config/settings.defaults.js`
  - `settingsModalEditorTabSections`
  - `moduleImportSequence`

旧デザインの CodeMirror 装飾拡張（editor-only）は廃止し、TeX ソース書き換え方式に変更しました。
