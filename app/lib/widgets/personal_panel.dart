import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/personal_library.dart';
import '../providers/server_provider.dart';
import '../providers/reading_progress_provider.dart';
import '../providers/comics_providers.dart';

class PersonalButton extends ConsumerWidget {
  const PersonalButton(this.detail, {super.key});
  final ComicDetail detail;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final url = ref.watch(serverSessionProvider).url;
    final status = ref
        .watch(personalProvider(url))
        .value
        ?.status(detail.comic.id, started: detail.progress != null);
    return IconButton(
      tooltip: '书库管理 · ${status?.label ?? "本机"}',
      icon: Icon(
        status == ReadingState.done
            ? Icons.task_alt
            : Icons.collections_bookmark_outlined,
      ),
      onPressed: () => showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        builder: (_) => PersonalPanel(detail, url),
      ),
    );
  }
}

class PersonalPanel extends ConsumerWidget {
  const PersonalPanel(this.detail, this.server, {super.key});
  final ComicDetail detail;
  final String server;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(personalProvider(server));
    final data = state.value;
    final store = ref.read(personalProvider(server).notifier);
    if (data == null) {
      return SafeArea(
        child: ListTile(
          title: Text(state.hasError ? '读取失败，点击重试' : '正在读取'),
          onTap: () => ref.invalidate(personalProvider(server)),
        ),
      );
    }
    final id = detail.comic.id;
    Future<void> save(Future<void> task) async {
      try {
        await task;
      } catch (e) {
        if (context.mounted) {
          await showDialog<void>(
            context: context,
            builder: (ctx) => AlertDialog(
              content: Text(e is FormatException ? e.message : '保存失败，请重试'),
              actions: [
                TextButton(
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('确定'),
                ),
              ],
            ),
          );
        }
      }
    }

    Future<void> edit(String kind, [String? name]) async {
      var input = name ?? '';
      final value = await showDialog<String>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(name == null ? '新建$kind' : '重命名$kind'),
          content: TextFormField(
            initialValue: input,
            maxLength: 40,
            autofocus: true,
            onChanged: (v) => input = v,
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('取消'),
            ),
            FilledButton(
              onPressed: () => Navigator.pop(ctx, input),
              child: const Text('保存'),
            ),
          ],
        ),
      );
      if (value != null) {
        await save(
          store.group(kind, name ?? value, rename: name == null ? null : value),
        );
      }
    }

    final pending = ref.watch(localReadingProgressProvider(id))?.entry;
    final current = data.status(
      id,
      started: pending != null || detail.progress != null,
    );
    return SafeArea(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              '本机书库 · ${detail.comic.title}',
              style: Theme.of(context).textTheme.titleLarge,
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              children: [
                for (final s in ReadingState.values)
                  ChoiceChip(
                    label: Text(s.label),
                    selected: current == s,
                    onSelected: (_) => save(
                      store.mark(
                        id,
                        s,
                        pending?.chapterId ?? detail.progress?.chapterId,
                        detail.chapters.length,
                      ),
                    ),
                  ),
              ],
            ),
            const Text('重读时可改为阅读中，保留原进度和完成历史。'),
            if ((data.book(id)['seen'] as int? ?? detail.chapters.length) <
                detail.chapters.length)
              TextButton.icon(
                onPressed: () => save(
                  store.updateBook(id, (b) {
                    b['seen'] = detail.chapters.length;
                    return true;
                  }),
                ),
                icon: const Icon(Icons.done_all),
                label: const Text('清除新章提示'),
              ),
            if (data.history(id).isNotEmpty)
              ExpansionTile(
                title: const Text('完成记录'),
                children: [
                  for (final h in data.history(id))
                    ListTile(
                      title: Text(
                        DateTime.parse(
                          h['time'],
                        ).toLocal().toString().split('.').first,
                      ),
                      subtitle: Text(
                        '共 ${h["count"]} 章 · ${detail.chapters.where((c) => c.id == h["chapter"]).firstOrNull?.title ?? "章节未知"}',
                      ),
                    ),
                ],
              ),
            for (final kind in ['收藏夹', '标签']) ...[
              const Divider(),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      kind,
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () => edit(kind),
                    icon: const Icon(Icons.add),
                    label: Text('新建$kind'),
                  ),
                ],
              ),
              for (final entry in data.groups(kind).entries)
                ListTile(
                  leading: Icon(
                    entry.value.contains(id)
                        ? Icons.check_box
                        : Icons.check_box_outline_blank,
                  ),
                  title: Text('${entry.key}（${entry.value.length}）'),
                  onTap: () => save(store.group(kind, entry.key, toggle: id)),
                  trailing: PopupMenuButton<String>(
                    onSelected: (v) async {
                      if (v == '改名') {
                        await edit(kind, entry.key);
                        return;
                      }
                      final ok = await showDialog<bool>(
                        context: context,
                        builder: (ctx) => AlertDialog(
                          title: Text('删除$kind「${entry.key}」？'),
                          content: const Text('只移除分类，漫画、服务器收藏和进度会保留。'),
                          actions: [
                            TextButton(
                              onPressed: () => Navigator.pop(ctx),
                              child: const Text('取消'),
                            ),
                            TextButton(
                              onPressed: () => Navigator.pop(ctx, true),
                              child: const Text('删除'),
                            ),
                          ],
                        ),
                      );
                      if (ok == true) {
                        await save(store.group(kind, entry.key, delete: true));
                      }
                    },
                    itemBuilder: (_) => [
                      for (final v in ['改名', '删除'])
                        PopupMenuItem(value: v, child: Text(v)),
                    ],
                  ),
                ),
            ],
            const Text('分类仅保存在本机，取消服务器收藏不影响分类。'),
            ExpansionTile(
              title: const Text('改名影响'),
              subtitle: Text('漫画 ID $id · 保留原 ID 时以下本机记录会随书保留'),
              children: [
                ListTile(
                  title: Text(
                    '完成记录 ${data.history(id).length} 次 · 书签 ${(data.book(id)['marks'] as List?)?.length ?? 0} 个',
                  ),
                  subtitle: Text(
                    pending == null
                        ? '没有待同步断点'
                        : '待同步 · ${pending.chapterTitle} 第 ${pending.pageNumber + 1} 页',
                  ),
                ),
                for (final kind in ['收藏夹', '标签'])
                  ListTile(
                    title: Text(kind),
                    subtitle: Text(
                      data.memberships(id, kind).isEmpty
                          ? '无'
                          : data.memberships(id, kind).join('、'),
                    ),
                  ),
                const Text('请在每台设备分别核对。更改作者名不会转移原作者收藏。'),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
