# source-color モジュール（issue #33）

verbatim／listings 環境内のソースコードを、構文要素別に色付けするエディタ機能です。
LaTeX ソースを listings へ書き換えるのではなく、CodeMirror の装飾（独自の描画処理）で
エディタ上の既存コードブロックへ即時に色付けを適用します。

## issue #33 との対応

| 要件 | 実装 |
| --- | --- |
| 対応パッケージ・環境（verbatim / listings） | `verbatim`, `verbatim*`, `Verbatim`, `boxedverbatim`, `lstlisting` を検出 |
| プログラミング言語の指定・自動判定 | Settings の言語選択、`lstlisting` の `language=…`（優先）、内容からの自動判定 |
| 構文要素に応じた自動色付け | keyword（紫）、type（青）、function（黄土色）、literal（オレンジ）、comment（緑） |
| 構文要素ごとの配色変更 | Settings の各カテゴリ色入力 |
| 配色テーマの一括適用 | 標準／パステル／高コントラスト／暖色テーマで全カテゴリを一括置換 |
| 既存ソースコードブロックへの適用 | 拡張が全環境を自動装飾。設定変更イベントで既存ブロックを再装飾 |

## 構成

- `index.mjs` — サーバー側モジュール登録（ルート・DBは持たない）
- `frontend/js/util/source-color.ts` — 環境検出・言語判定・トークン分類・色設定・テーマ
- `frontend/js/extensions/source-color-extension.ts` — CodeMirror ViewPlugin（装飾と配色変数）
- `frontend/js/settings/source-color-settings.tsx` — Settings 画面の配色・言語・テーマ UI
- `frontend/js/settings/source-color-settings-section.tsx` — Settings modal の Editor タブ用フック
- `app/test/source-color.test.mjs` — 純粋関数の Node 24 テスト

## 登録箇所

- `services/web/config/settings.defaults.js`
  - `sourceEditorExtensions`
  - `settingsModalEditorTabSections`
  - `moduleImportSequence`
- `RailTabKey` は追加しません（Settings modal の Editor タブに組み込みます）。

## 注意

- 色付けはエディタ（source／visual）の表示であり、PDF コンパイル時の listings 設定変更ではありません。
  PDF 側の色付けを必要とする場合は、将来 listings への変換支援を別途設計する余地があります。
