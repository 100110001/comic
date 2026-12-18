import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../widgets/display_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/chapter.dart';
import '../models/comic.dart';
import '../providers/comics_providers.dart';
import '../providers/server_provider.dart';
import '../providers/reading_progress_provider.dart';
import '../theme.dart';
import '../utils/user_error.dart';
import '../widgets/status_views.dart';
import '../widgets/loading_placeholders.dart';
import 'reader_screen.dart';
import '../widgets/personal_panel.dart';
import '../services/library_reading_session.dart';
import 'discovery_screen.dart';

class DetailScreen extends ConsumerStatefulWidget {
  final int comicId;
  final LibraryReadingSession? readingSession;
  const DetailScreen({super.key, required this.comicId, this.readingSession});

  @override
  ConsumerState<DetailScreen> createState() => _DetailScreenState();
}

class _DetailScreenState extends ConsumerState<DetailScreen> {
  bool _directoryBusy = false;

  Future<void> _openDirectory() async {
    if (_directoryBusy) return;
    final generation = ref.read(serverSessionProvider).generation;
    setState(() => _directoryBusy = true);
    try {
      await openComicDirectory(ref, widget.comicId);
      if (mounted && ref.read(serverSessionProvider).generation == generation) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('已请求在后端电脑打开漫画目录')));
      }
    } catch (error) {
      if (mounted && ref.read(serverSessionProvider).generation == generation) {
        _showError(error, '打开漫画目录失败');
      }
    } finally {
      if (mounted) setState(() => _directoryBusy = false);
    }
  }

  Future<void> _copyText(String text, String label) async {
    try {
      await Clipboard.setData(ClipboardData(text: text));
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(SnackBar(content: Text('已复制$label')));
      }
    } catch (error) {
      if (mounted) _showError(error, '复制$label失败');
    }
  }

  Future<void> _toggleFavorite() async {
    if (ref.read(favoriteMutationsProvider).comicBusy(widget.comicId)) return;
    final detail = ref.read(currentComicDetailProvider(widget.comicId)).value;
    if (detail == null) return;
    final generation = ref.read(serverSessionProvider).generation;
    try {
      await ref
          .read(favoriteMutationsProvider.notifier)
          .setComicFavorite(
            comicId: widget.comicId,
            favorited: !detail.favorited,
          );
    } catch (error) {
      if (mounted && ref.read(serverSessionProvider).generation == generation) {
        _showError(error, '收藏操作失败');
      }
    }
  }

  Future<void> _toggleAuthorFavorite() async {
    final detail = ref.read(currentComicDetailProvider(widget.comicId)).value;
    final author = detail?.comic.author;
    if (detail == null ||
        author == null ||
        ref.read(favoriteMutationsProvider).authorBusy(author)) {
      return;
    }
    final generation = ref.read(serverSessionProvider).generation;
    try {
      await ref
          .read(favoriteMutationsProvider.notifier)
          .setAuthorFavorite(
            author: author,
            favorited: !detail.authorFavorited,
          );
    } catch (error) {
      if (mounted && ref.read(serverSessionProvider).generation == generation) {
        _showError(error, '作者收藏操作失败');
      }
    }
  }

  void _showError(Object error, String fallback) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(userMessageFor(error, fallback: fallback))),
    );
  }

  Future<void> _reviewProgress() async {
    final pending = ref.read(localReadingProgressProvider(widget.comicId));
    if (pending == null) return;
    final client = ref.read(apiClientProvider);
    final queue = ref.read(readingProgressQueueProvider.notifier);
    try {
      final rev = await client.getProgressRevision(widget.comicId);
      final pos = client.serverPosition(widget.comicId);
      if (!mounted || client != ref.read(apiClientProvider)) return;
      if (pos == null || pending.baseline == rev) {
        await queue.sync(client);
      } else {
        final chapters = ref
            .read(currentComicDetailProvider(widget.comicId))
            .value
            ?.chapters;
        final title =
            chapters?.where((c) => c.id == pos.chapterId).firstOrNull?.title ??
            '章节 ${pos.chapterId}';
        final local = await showDialog<bool>(
          context: context,
          builder: (dialog) => AlertDialog(
            title: const Text('选择阅读进度'),
            content: Text(
              '本机 · ${pending.entry.chapterTitle} 第 ${pending.entry.pageNumber + 1} 页\n服务器 · $title 第 ${pos.pageNumber + 1} 页',
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialog),
                child: const Text('稍后选择'),
              ),
              TextButton(
                onPressed: () => Navigator.pop(dialog, false),
                child: const Text('采用服务器'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(dialog, true),
                child: const Text('保留本机'),
              ),
            ],
          ),
        );
        if (local == null || !mounted) return;
        await queue.resolve(client, pending, rev, local: local);
      }
      if (mounted &&
          ref.read(localReadingProgressProvider(widget.comicId)) != null) {
        throw StateError('未同步');
      }
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('同步失败或进度已变化，请重新核对')));
      }
    }
  }

  void _continueReading(
    ({int chapterId, int pageNumber, int? imageId, int? revision}) progress,
  ) {
    final detail = ref.read(currentComicDetailProvider(widget.comicId)).value;
    var chapterTitle = '';
    for (final c in detail?.chapters ?? const <Chapter>[]) {
      if (c.id == progress.chapterId) {
        chapterTitle = c.title;
        break;
      }
    }
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => ReaderScreen(
          comicId: widget.comicId,
          chapterId: progress.chapterId,
          title: chapterTitle,
          initialPage: progress.pageNumber,
          initialImageId: progress.imageId,
          initialRevision: progress.revision,
          readingSession: widget.readingSession,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final detailAsync = ref.watch(currentComicDetailProvider(widget.comicId));
    final detail = detailAsync.value;
    final mutations = ref.watch(favoriteMutationsProvider);
    final favoriteBusy = mutations.comicBusy(widget.comicId);
    final authorFavoriteBusy = mutations.authorBusy(detail?.comic.author ?? '');
    final pending = ref.watch(localReadingProgressProvider(widget.comicId));
    final local = pending?.position;
    final progress =
        local != null &&
            detail?.chapters.any((chapter) => chapter.id == local.chapterId) ==
                true
        ? local
        : detail?.progress;
    final c = context.appColors;

    return Scaffold(
      appBar: AppBar(
        title: Text(
          detail?.comic.title ?? '',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        actions: [
          if (detail != null) PersonalButton(detail),
          if (pending != null)
            IconButton(
              onPressed: _reviewProgress,
              tooltip: '核对本机与服务器进度',
              icon: const Icon(Icons.cloud_sync_outlined),
            ),
          if (detail != null)
            IconButton(
              tooltip: detail.favorited ? '取消收藏' : '收藏',
              icon: Icon(
                detail.favorited ? Icons.favorite : Icons.favorite_border,
                color: detail.favorited ? c.favorite : c.text1,
              ),
              onPressed: favoriteBusy ? null : _toggleFavorite,
            ),
        ],
      ),
      body: detail == null && detailAsync.isLoading
          ? const ComicInfoSkeleton(chapters: true)
          : detail == null && detailAsync.hasError
          ? StatusView(
              icon: Icons.cloud_off,
              message: userMessageFor(detailAsync.error, fallback: '加载失败'),
              actionLabel: '重试',
              onAction: () =>
                  ref.invalidate(comicDetailProvider(widget.comicId)),
            )
          : LayoutBuilder(
              builder: (ctx, constraints) {
                final header = _Header(
                  vertical:
                      constraints.maxWidth >= 720 &&
                      MediaQuery.textScalerOf(ctx).scale(16) <= 20,
                  comic: detail!.comic,
                  favorited: detail.favorited,
                  authorFavorited: detail.authorFavorited,
                  onToggleFavorite: favoriteBusy ? null : _toggleFavorite,
                  onToggleAuthorFavorite: authorFavoriteBusy
                      ? null
                      : _toggleAuthorFavorite,
                  onAuthorTap: (author) => Navigator.push(
                    ctx,
                    MaterialPageRoute(
                      builder: (_) => DiscoveryScreen(author: author),
                    ),
                  ),
                  onOpenDirectory: _directoryBusy ? null : _openDirectory,
                  directoryBusy: _directoryBusy,
                  onCopyTitle: () => _copyText(detail.comic.title, '漫画标题'),
                  onCopyAuthor: () => _copyText(detail.comic.author!, '作者名'),
                  progress: progress,
                  onContinue: progress == null
                      ? detail.chapters.isEmpty
                            ? null
                            : () {
                                final first = detail.chapters.first;
                                Navigator.push(
                                  ctx,
                                  MaterialPageRoute(
                                    builder: (_) => ReaderScreen(
                                      comicId: widget.comicId,
                                      chapterId: first.id,
                                      title: first.title,
                                      initialPage: 0,
                                      readingSession: widget.readingSession,
                                    ),
                                  ),
                                );
                              }
                      : () => _continueReading(progress),
                );
                final gutter = constraints.maxWidth >= 720 ? 32.0 : 12.0;
                final inset =
                    (constraints.maxWidth - 1120).clamp(
                      gutter * 2,
                      double.infinity,
                    ) /
                    2;
                return CustomScrollView(
                  slivers: [
                    SliverPadding(
                      padding: EdgeInsets.fromLTRB(
                        inset,
                        AppSpacing.md,
                        inset,
                        AppSpacing.lg,
                      ),
                      sliver: SliverToBoxAdapter(child: header),
                    ),
                    SliverPadding(
                      padding: EdgeInsets.symmetric(horizontal: inset),
                      sliver: _ChapterList(
                        readingSession: widget.readingSession,
                        comicId: widget.comicId,
                        chapters: detail.chapters,
                        currentChapterId: progress?.chapterId,
                        asSliver: true,
                      ),
                    ),
                  ],
                );
              },
            ),
    );
  }
}

class _Header extends StatelessWidget {
  final bool vertical;
  final Comic comic;
  final bool favorited;
  final bool authorFavorited;
  final VoidCallback? onToggleFavorite;
  final VoidCallback? onToggleAuthorFavorite;
  final void Function(String author)? onAuthorTap;
  final ({int chapterId, int pageNumber, int? imageId, int? revision})?
  progress;
  final VoidCallback? onContinue;
  final VoidCallback? onOpenDirectory;
  final bool directoryBusy;
  final VoidCallback onCopyTitle;
  final VoidCallback onCopyAuthor;

  const _Header({
    required this.vertical,
    required this.comic,
    required this.favorited,
    required this.authorFavorited,
    this.onToggleFavorite,
    this.onToggleAuthorFavorite,
    this.onAuthorTap,
    this.progress,
    this.onContinue,
    this.onOpenDirectory,
    required this.directoryBusy,
    required this.onCopyTitle,
    required this.onCopyAuthor,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final cover = ClipRRect(
      borderRadius: BorderRadius.circular(kRadiusThumb),
      child: SizedBox(
        width: vertical ? 200 : 96,
        height: vertical ? 200 * 4 / 3 : 128,
        child: comic.coverUrl != null
            ? DisplayNetworkImage(
                comic.coverUrl!,
                fit: BoxFit.cover,
                errorBuilder: (_, _, _) => _placeholder(context),
              )
            : _placeholder(context),
      ),
    );
    final metadata = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: Text(
                comic.title,
                style: Theme.of(context).textTheme.titleLarge,
              ),
            ),
            IconButton(
              tooltip: '复制漫画标题',
              icon: const Icon(Icons.copy_outlined, size: 18),
              onPressed: onCopyTitle,
            ),
          ],
        ),
        if (comic.author?.trim().isNotEmpty == true) ...[
          const SizedBox(height: AppSpacing.xs),
          Row(
            children: [
              Flexible(
                child: TextButton(
                  style: TextButton.styleFrom(
                    padding: EdgeInsets.zero,
                    alignment: Alignment.centerLeft,
                  ),
                  onPressed: () => onAuthorTap?.call(comic.author!),
                  child: Text(
                    comic.author!,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ),
              IconButton(
                tooltip: '复制作者名',
                icon: const Icon(Icons.copy_outlined, size: 18),
                onPressed: onCopyAuthor,
              ),
              IconButton(
                tooltip: authorFavorited ? '取消收藏作者' : '收藏作者',
                icon: Icon(
                  authorFavorited ? Icons.star : Icons.star_border,
                  color: authorFavorited ? c.star : c.text2,
                  size: 20,
                ),
                onPressed: onToggleAuthorFavorite,
              ),
            ],
          ),
        ],
        const SizedBox(height: AppSpacing.xs),
        Wrap(
          spacing: AppSpacing.xs,
          runSpacing: AppSpacing.xs,
          children: [
            _stat(
              context,
              Icons.auto_stories_outlined,
              '${comic.chapterCount} 话',
            ),
            _stat(
              context,
              Icons.photo_library_outlined,
              '${comic.imageCount} 页',
            ),
          ],
        ),
      ],
    );
    final actions = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        OutlinedButton.icon(
          icon: Icon(
            favorited ? Icons.favorite : Icons.favorite_border,
            color: favorited ? c.favorite : c.text2,
            size: 18,
          ),
          label: Text(favorited ? '取消收藏' : '收藏漫画'),
          onPressed: onToggleFavorite,
        ),
        const SizedBox(height: AppSpacing.sm),
        Tooltip(
          message: '在运行后端的电脑上打开漫画原文件夹',
          child: OutlinedButton.icon(
            icon: const Icon(Icons.folder_open_outlined, size: 18),
            label: Text(directoryBusy ? '正在打开…' : '打开本地目录（后端电脑）'),
            onPressed: onOpenDirectory,
          ),
        ),
        const SizedBox(height: AppSpacing.md),
        if (progress != null) ...[
          Text(
            '上次读到第 ${progress!.pageNumber + 1} 页',
            style: Theme.of(context).textTheme.bodySmall,
          ),
          const SizedBox(height: AppSpacing.xs),
        ],
        FilledButton.icon(
          icon: const Icon(Icons.menu_book_outlined, size: 20),
          label: Text(
            progress != null
                ? '继续阅读'
                : onContinue != null
                ? '开始阅读'
                : '暂无章节',
          ),
          onPressed: onContinue,
        ),
      ],
    );
    return Container(
      padding: EdgeInsets.all(vertical ? AppSpacing.lg : AppSpacing.md),
      decoration: BoxDecoration(
        color: c.surface1,
        border: Border.all(color: c.border),
        borderRadius: BorderRadius.circular(kRadiusCard),
      ),
      child: vertical
          ? Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                cover,
                const SizedBox(width: AppSpacing.lg),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      metadata,
                      const SizedBox(height: AppSpacing.lg),
                      Align(
                        alignment: Alignment.centerLeft,
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 360),
                          child: actions,
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            )
          : Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    cover,
                    const SizedBox(width: AppSpacing.md),
                    Expanded(child: metadata),
                  ],
                ),
                const SizedBox(height: AppSpacing.lg),
                actions,
              ],
            ),
    );
  }

  Widget _stat(BuildContext context, IconData icon, String label) {
    final c = context.appColors;
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.sm,
        vertical: AppSpacing.xxs,
      ),
      decoration: BoxDecoration(
        color: c.surface2,
        borderRadius: BorderRadius.circular(kRadiusSmall),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 14, color: c.accent),
          const SizedBox(width: AppSpacing.xxs),
          Text(label, style: TextStyle(color: c.accent, fontSize: 14)),
        ],
      ),
    );
  }

  Widget _placeholder(BuildContext context) {
    final c = context.appColors;
    return Container(
      width: 100,
      height: 140,
      color: c.surface2,
      child: Icon(Icons.image_not_supported, color: c.text2),
    );
  }
}

class _ChapterList extends StatelessWidget {
  final LibraryReadingSession? readingSession;
  final int comicId;
  final List<Chapter> chapters;
  final int? currentChapterId;
  final bool asSliver;
  const _ChapterList({
    this.readingSession,
    required this.comicId,
    required this.chapters,
    this.currentChapterId,
    this.asSliver = false,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final sliver = SliverPadding(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.xs,
        AppSpacing.lg,
        AppSpacing.lg,
      ),
      sliver: SliverList.builder(
        itemCount: chapters.length + 1,
        itemBuilder: (ctx, i) {
          if (i == 0) {
            return Padding(
              padding: const EdgeInsets.only(
                top: AppSpacing.sm,
                bottom: AppSpacing.lg,
              ),
              child: Row(
                children: [
                  Icon(
                    Icons.format_list_bulleted_rounded,
                    color: c.accent,
                    size: 20,
                  ),
                  const SizedBox(width: AppSpacing.xs),
                  Text('章节目录', style: Theme.of(ctx).textTheme.titleMedium),
                  const SizedBox(width: AppSpacing.sm),
                  Text(
                    '${chapters.length} 话',
                    style: TextStyle(color: c.text2, fontSize: 14),
                  ),
                ],
              ),
            );
          }
          final ch = chapters[i - 1];
          final isCurrent = ch.id == currentChapterId;
          return Padding(
            padding: const EdgeInsets.only(bottom: AppSpacing.xxs),
            child: Material(
              color: c.surface1,
              borderRadius: BorderRadius.circular(kRadiusButton),
              clipBehavior: Clip.antiAlias,
              child: ListTile(
                leading: Container(
                  width: 36,
                  height: 36,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: c.accent.withValues(alpha: isCurrent ? 0.18 : 0.08),
                    borderRadius: BorderRadius.circular(kRadiusThumb),
                  ),
                  child: Text(
                    '$i',
                    style: TextStyle(color: c.accent, fontSize: 14),
                  ),
                ),
                title: Text(
                  ch.title,
                  style: TextStyle(
                    color: isCurrent ? c.accent : c.text1,
                    fontSize: 16,
                    fontWeight: isCurrent ? FontWeight.w600 : FontWeight.w400,
                  ),
                ),
                subtitle: isCurrent
                    ? Text(
                        '上次读到这里',
                        style: TextStyle(color: c.accent, fontSize: 14),
                      )
                    : null,
                trailing: Icon(
                  isCurrent ? Icons.menu_book : Icons.chevron_right,
                  color: isCurrent ? c.accent : c.text2,
                  size: 20,
                ),
                onTap: () => Navigator.push(
                  ctx,
                  MaterialPageRoute(
                    builder: (_) => ReaderScreen(
                      readingSession: readingSession,
                      comicId: comicId,
                      chapterId: ch.id,
                      title: ch.title,
                    ),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
    return asSliver ? sliver : CustomScrollView(slivers: [sliver]);
  }
}
