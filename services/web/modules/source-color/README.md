# source-color モジュール（issue #33）

TeX ソース側を書き換えて、verbatim／lstlisting ブロック内のソースコードへ
構文要素別の `\textcolor` コマンドを付与する機能です。
操作 UI は左レールの「ソースコード配色」タブ（SVG Preview の直下）に置きます。

## アプローチ

- 左レール「ソースコード配色」パネルの「既存ソースコードブロックに適用」
  ボタンが、現在開いている `.tex` の既存ブロックを書き換える。
- `verbatim` 系は `lstlisting` に変換し、`lstlisting` は既存の
  `[language=...]` 引数を保持する。
- 各トークンは listings の escape マーカーで囲み、
  `(*@\textcolor[HTML]{色}{トークン}@*)` を挿入する。
- 再適用は既存の escape コマンドを剥がして再色付けするため、コマンドが
  入れ子・増加しない。設定変更時は同じ箇所の色だけを更新する。既存プリ
  アンブル行は重複追加しない。
- プリアンブルへ `listings`、`xcolor`、`escapeinside={(*@}{@*)}`、
  listings 既定スタイルを無効化する `lstset` を追加する。
- 特殊文字（`% # $ _ & { } \ ^ ~`）は TeX テキストモード用マクロへエスケープする。
- 色付けは PDF 出力でも有効になる。

## issue #33 との対応

| 要件 | 実装 |
| --- | --- |
| 対応パッケージ・環境（verbatim / listings） | `verbatim`, `verbatim*`, `Verbatim`, `boxedverbatim`, `lstlisting` を検出・変換 |
| プログラミング言語の指定・自動判定 | レールパネルの言語選択、`lstlisting` の `language=…`（優先）、内容からの自動判定 |
| 構文要素に応じた自動色付け | keyword（紫）、type（青）、function（黄土色）、literal（オレンジ）、comment（緑） |
| 構文要素ごとの配色変更 | レールパネルの各カテゴリ色入力 |
| 配色テーマの一括適用 | 標準／パステル／高コントラスト／暖色テーマで全カテゴリを一括置換 |
| 既存ソースコードブロックへの適用 | 現在の .tex を書き換える明示ボタン。既存ブロックは自動検出 |

## 構成

- `index.mjs` — サーバー側モジュール登録（ルート・DBは持たない）
- `frontend/js/util/source-color.ts` — 環境検出・言語判定・トークン分類・TeX 書き換え・色設定
- `frontend/js/rail/source-color-rail-entry.tsx` — 左レールタブ定義
- `frontend/js/rail/SourceColorPanel.tsx` — パネル本体＋適用ボタン
- `app/test/source-color.test.mjs` — 純粋関数・TeX書き換えの Node 24 テスト

## 登録箇所

- `services/web/config/settings.defaults.js`
  - `railEntries`（SVG Preview の直後に登録）
  - `moduleImportSequence`
- `services/web/frontend/js/features/ide-react/context/rail-context.tsx`
  - `RailTabKey` に `source-color` を追加

Settings modal の Editor タブには置きません。
