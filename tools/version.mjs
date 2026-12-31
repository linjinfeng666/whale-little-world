#!/usr/bin/env node
/* =========================================================
   tools/version.mjs —— 网页小世界 · 发版小工具（零依赖，Node 18+）
     node tools/version.mjs check                 检查版本号是否一致（VERSION / main.js / 3d/index.html）
     node tools/version.mjs tag v0.5.0            给当前 HEAD 打带注释的版本标签（要求工作区干净、版本号一致）
     node tools/version.mjs archive [输出目录]     把 HEAD（已提交内容）打成 存档/网页小世界-vX.Y.Z.zip
     node tools/version.mjs log                   列出已有标签与当前版本
   约定见仓库根 CHANGELOG.md「版本管理约定」。
   ========================================================= */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const version = read('VERSION').trim();
const mainJs = read('3d/js/main.js');
const indexHtml = read('3d/index.html');
const svMain = (mainJs.match(/S\.VERSION\s*=\s*'([^']+)'/) || [])[1] || null;
const svTitle = (indexHtml.match(/<title>[^<]*v(\d+\.\d+\.\d+)/) || [])[1] || null;
const svPill = (indexHtml.match(/pill__soft">[^<]*v(\d+\.\d+\.\d+)/) || [])[1] || null;
const tagVersion = version.replace(/^v/, '');
const git = (args, opts = {}) => execFileSync('git', args, { cwd: root, stdio: 'pipe', encoding: 'utf8', ...opts }).trim();
const hasGit = fs.existsSync(path.join(root, '.git'));
const cmd = process.argv[2] || 'check';

function cmdCheck() {
  const ok = svMain === tagVersion && svTitle === tagVersion && svPill === tagVersion;
  console.log('VERSION              :', version);
  console.log('3d/js/main.js        :', 'SW3D.VERSION =', svMain);
  console.log('3d/index.html title  :', svTitle);
  console.log('3d/index.html pill   :', svPill);
  console.log(ok ? '✔ 版本号一致' : '✖ 版本号不一致：请同步 VERSION、3d/js/main.js 的 S.VERSION、3d/index.html 的标题与牌子');
  if (!ok) process.exitCode = 1;
}

function cmdTag() {
  const name = process.argv[3] || ('v' + tagVersion);
  if (name.replace(/^v/, '') !== tagVersion) {
    console.error(`✖ 标签 ${name} 与 VERSION（${version}）不一致：请先改 VERSION / CHANGELOG / 页面版本号`);
    process.exit(1);
  }
  if (!hasGit) { console.error('✖ 这里不是 git 仓库'); process.exit(1); }
  let dirty = '';
  try { dirty = git(['status', '--porcelain']); } catch (e) { /* ignore */ }
  if (dirty) { console.error('✖ 工作区还有未提交的改动，先 commit 再打标签：\n' + dirty); process.exit(1); }
  try { git(['rev-parse', '-q', '--verify', 'refs/tags/' + name]); console.log('标签已存在：', name); return; } catch (e) { /* not exists */ }
  git(['tag', '-a', name, '-m', `网页小世界 ${name}`]);
  console.log('✔ 已打标签', name, '→', git(['rev-parse', '--short', 'HEAD']));
  console.log('  下一步：git push origin main --follow-tags');
}

function cmdArchive() {
  if (!hasGit) { console.error('✖ 这里不是 git 仓库'); process.exit(1); }
  const outDir = path.resolve(process.argv[3] || path.join(root, '..', '存档'));
  fs.mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, `网页小世界-v${tagVersion}.zip`);
  git(['archive', '--format=zip', `--prefix=网页小世界-v${tagVersion}/`, '-o', file, 'HEAD']);
  const bytes = fs.statSync(file).size;
  console.log(`✔ 已生成存档 ${file}（${(bytes / 1048576).toFixed(2)} MB，只含已入库文件）`);
  console.log('  含未提交改动？不含——存档只取 HEAD；发版前先提交。');
}

function cmdLog() {
  console.log('当前版本：', version);
  if (!hasGit) return;
  try { console.log(git(['log', '--oneline', '--decorate', '-8'])); } catch (e) { console.log('(读 git 历史失败)'); }
  console.log('\n标签：');
  try { console.log(git(['tag', '-n1', '--sort=v:refname']) || '(还没有标签)'); } catch (e) { console.log('(无)'); }
}

if (cmd === 'check') cmdCheck();
else if (cmd === 'tag') cmdTag();
else if (cmd === 'archive') cmdArchive();
else if (cmd === 'log') cmdLog();
else { console.log('用法: node tools/version.mjs [check | tag vX.Y.Z | archive [输出目录] | log]'); process.exitCode = cmd === 'help' ? 0 : 2; }
