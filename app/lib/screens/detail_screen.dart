import 'package:flutter/rendering.dart' show RenderSliver;
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../models/chapter.dart';
import '../models/comic.dart';
import '../platform.dart';
import '../providers/comics_providers.dart';
import '../providers/reading_progress_provider.dart';
import '../providers/server_provider.dart';
import '../services/library_reading_session.dart';
import '../theme.dart';
import '../widgets/press_feedback.dart';
import '../utils/display_title.dart';
import '../utils/user_error.dart';
import '../widgets/comic_grid.dart';
import '../widgets/comic_summary_layout.dart';
import '../widgets/display_network_image.dart';
import '../widgets/loading_placeholders.dart';
import '../widgets/overflow_tooltip.dart';
import '../widgets/page_heading.dart';
import '../widgets/status_views.dart';
import 'discovery_screen.dart';
import 'reader_screen.dart';

class DetailScreen extends ConsumerStatefulWidget {
  final int comicId;
  final LibraryReadingSession? readingSession;
  const DetailScreen({super.key, required this.comicId, this.readingSession});

  @override
  ConsumerState<DetailScreen> createState() => _DetailScreenState();
}

class _DetailScreenState extends ConsumerState<DetailScreen> {
  bool _descending = false;
  bool _directoryBusy = false;

  Future<void> _openDirectory() async {
    if (_directoryBusy) return;
    final generation = ref.read(serverSessionProvider).generation;
    setState(() => _directoryBusy = true);
    try {
      await openComicDirectory(ref, widget.comicId);
      if (mounted && ref.read(serverSessionProvider).generation == generation) {
        ScaffoldMessenger.of(context)
            .showSnackBar(const SnackBar(content: Text('已请求在后端电脑打开漫画目录')));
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
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('已复制$label')));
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
              ).withFeedback(),
              TextButton(
                onPressed: () => Navigator.pop(dialog, false),
                child: const Text('采用服务器'),
              ).withFeedback(),
              FilledButton(
                onPressed: () => Navigator.pop(dialog, true),
                child: const Text('保留本机'),
              ).withFeedback(),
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
        ScaffoldMessenger.of(context)
            .showSnackBar(const SnackBar(content: Text('同步失败或进度已变化，请重新核对')));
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
    const folderLabel = '在运行后端的电脑上打开漫画原文件夹';
    const progressLabel = '核对本机与服务器进度';
    final tips = TooltipVisibility.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('漫画详情'),
        actions: [
          if (detail != null)
            IconButton(
              tooltip: folderLabel,
              onPressed: _directoryBusy ? null : _openDirectory,
              icon: Icon(
                Icons.folder_open_outlined,
                semanticLabel: tips ? null : folderLabel,
              ),
            ),
          if (pending != null)
            IconButton(
              onPressed: _reviewProgress,
              tooltip: progressLabel,
              icon: Icon(
                Icons.cloud_sync_outlined,
                semanticLabel: tips ? null : progressLabel,
              ),
            ),
        ],
      ),
      body: detail == null && detailAsync.hasError
          ? StatusView(
              icon: Icons.cloud_off,
              message: userMessageFor(detailAsync.error, fallback: '加载失败'),
              actionLabel: '重试',
              onAction: () =>
                  ref.invalidate(comicDetailProvider(widget.comicId)),
            )
          : LayoutBuilder(
              builder: (ctx, constraints) {
                final inset = ComicGrid.horizontalPadding(ctx);
                final horizontal = ((constraints.maxWidth - 1008) / 2).clamp(
                  inset,
                  double.infinity,
                );
                final normalText = MediaQuery.textScalerOf(ctx).scale(16) <= 20;
                final wide = isDesktopAt(constraints.maxWidth) && normalText;
                if (detail == null) {
                  return ComicInfoSkeleton(
                    chapters: true,
                    wide: wide,
                    inset: horizontal,
                  );
                }
                final header = _Header(
                  wide: wide,
                  comic: detail.comic,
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
                  onCopyTitle: () => _copyText(detail.comic.title, '漫画标题'),
                  onCopyAuthor: () => _copyText(detail.comic.author!, '作者名'),
                  lastPage: progress == null ? null : progress.pageNumber + 1,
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
                final heading = _ChapterHeading(
                  count: detail.chapters.length,
                  pinned: constraints.maxHeight >= 280 && normalText,
                  descending: _descending,
                  reverse: () => setState(() => _descending = !_descending),
                );
                final chapters = _ChapterList(
                  readingSession: widget.readingSession,
                  comicId: widget.comicId,
                  chapters: detail.chapters,
                  currentChapterId: progress?.chapterId,
                  serverUrl: detail.comic.serverUrl,
                  descending: _descending,
                );
                return Padding(
                  padding: EdgeInsets.symmetric(horizontal: horizontal),
                  child: CustomScrollView(
                    slivers: [
                      SliverToBoxAdapter(
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            vertical: AppSpacing.md,
                          ),
                          child: header,
                        ),
                      ),
                      heading,
                      chapters,
                    ],
                  ),
                );
              },
            ),
    );
  }
}

class _Header extends StatelessWidget {
  final bool wide;
  final Comic comic;
  final bool favorited;
  final bool authorFavorited;
  final VoidCallback? onToggleFavorite;
  final VoidCallback? onToggleAuthorFavorite;
  final void Function(String author)? onAuthorTap;
  final int? lastPage;
  final VoidCallback? onContinue;
  final VoidCallback onCopyTitle;
  final VoidCallback onCopyAuthor;

  const _Header({
    required this.wide,
    required this.comic,
    required this.favorited,
    required this.authorFavorited,
    this.onToggleFavorite,
    this.onToggleAuthorFavorite,
    this.onAuthorTap,
    this.lastPage,
    this.onContinue,
    required this.onCopyTitle,
    required this.onCopyAuthor,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final placeholder = ColoredBox(
      color: c.surface2,
      child: Icon(Icons.menu_book_outlined, size: 32, color: c.text2),
    );
    final author = comic.author?.trim();
    return ComicSummaryLayout(
      wide: wide,
      cover: comic.coverUrl == null
          ? placeholder
          : DisplayNetworkImage(
              comic.coverUrl!,
              errorBuilder: (_, _, _) => placeholder,
            ),
      info: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _CopyTitle(displayTitle(comic.title), onCopyTitle),
          const SizedBox(height: AppSpacing.xxs),
          if (author != null && author.isNotEmpty)
            _authorRow(context, comic.author!)
          else
            Text('未知作者', style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: AppSpacing.sm),
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.xxs,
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
              if (lastPage != null)
                _stat(context, Icons.bookmark_outline, '上次读到第 $lastPage 页'),
            ],
          ),
        ],
      ),
      actions: _actions(context),
    );
  }

  Widget _actions(BuildContext context) {
    final c = context.appColors;
    final read = FilledButton.icon(
      onPressed: onContinue,
      icon: const Icon(Icons.menu_book_outlined),
      label: Text(
        lastPage != null
            ? '继续阅读'
            : onContinue != null
            ? '开始阅读'
            : '暂无章节',
      ),
    ).withFeedback();
    final favorite = OutlinedButton.icon(
      onPressed: onToggleFavorite,
      icon: Icon(
        favorited ? Icons.favorite : Icons.favorite_border,
        color: favorited ? c.favorite : c.text2,
      ),
      label: Text(favorited ? '取消收藏' : '收藏漫画'),
    ).withFeedback();
    return ComicSummaryActions(read: read, favorite: favorite);
  }

  Widget _authorRow(BuildContext context, String name) {
    final c = context.appColors;
    return Wrap(
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: AppSpacing.xs,
      children: [
        Semantics(
          hint: '复制作者名',
          child: InkWell(
            onTap: onCopyAuthor,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: OverflowTooltip(
                child: Text(
                  name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ),
            ),
          ),
        ),
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(
              child: TextButton.icon(
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  foregroundColor: c.text2,
                ),
                onPressed: () => onAuthorTap?.call(name),
                iconAlignment: IconAlignment.end,
                icon: const Icon(Icons.chevron_right, size: 16),
                label: const Text('看作品'),
              ).withFeedback(),
            ),
            IconButton(
              tooltip: authorFavorited ? '取消收藏作者' : '收藏作者',
              onPressed: onToggleAuthorFavorite,
              icon: Icon(
                authorFavorited ? Icons.star : Icons.star_border,
                color: authorFavorited ? c.star : c.text2,
              ),
            ),
          ],
        ),
      ],
    );
  }

  Widget _stat(BuildContext context, IconData icon, String label) {
    final c = context.appColors;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: ControlSize.icon, color: c.text2),
        const SizedBox(width: AppSpacing.xxs),
        Flexible(
          child: Text(label, style: Theme.of(context).textTheme.bodySmall),
        ),
      ],
    );
  }
}

class _CopyTitle extends StatefulWidget {
  const _CopyTitle(this.title, this.copy);
  final String title;
  final VoidCallback copy;
  @override
  State<_CopyTitle> createState() => _CopyTitleState();
}

class _CopyTitleState extends State<_CopyTitle> {
  bool expanded = false;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final style = Theme.of(context).textTheme.titleLarge;
      final measure = TextPainter(
        text: TextSpan(text: widget.title, style: style),
        textDirection: Directionality.of(context),
        textScaler: MediaQuery.textScalerOf(context),
        maxLines: 3,
      )..layout(maxWidth: box.maxWidth);
      final long = measure.didExceedMaxLines;
      measure.dispose();
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(
            hint: '复制漫画标题',
            child: InkWell(
              onTap: widget.copy,
              child: Text(
                widget.title,
                style: style,
                maxLines: expanded ? null : 3,
                overflow: expanded
                    ? TextOverflow.visible
                    : TextOverflow.ellipsis,
              ),
            ),
          ),
          if (long)
            TextButton(
              onPressed: () => setState(() => expanded = !expanded),
              child: Text(expanded ? '收起' : '展开'),
            ).withFeedback(),
        ],
      );
    },
  );
}

class _ChapterHeading extends StatelessWidget {
  const _ChapterHeading({
    required this.count,
    required this.pinned,
    required this.descending,
    required this.reverse,
  });

  final int count;
  final bool pinned;
  final bool descending;
  final VoidCallback reverse;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final heading = Container(
      padding: const EdgeInsets.only(
        bottom: AppSpacing.xs,
        top: AppSpacing.xxs,
      ),
      decoration: BoxDecoration(
        color: c.bg,
        border: Border(bottom: BorderSide(color: c.border)),
      ),
      child: Row(
        children: [
          Expanded(
            child: HeadingLabel(title: '章节目录', subtitle: '$count 话'),
          ),
          if (count > 1)
            TextButton.icon(
              icon: Icon(
                descending ? Icons.arrow_downward : Icons.arrow_upward,
              ),
              onPressed: () {
                // 吸顶后标题一直可见，按其前面的实际内容高度找回目录起点。
                final sliver = context.findRenderObject() as RenderSliver;
                final start = sliver.constraints.precedingScrollExtent;
                final position = Scrollable.of(context).position;
                if (position.pixels > start) position.jumpTo(start);
                reverse();
              },
              label: Text(descending ? '倒序' : '正序'),
            ).withFeedback(),
        ],
      ),
    );
    return pinned
        ? PinnedHeaderSliver(child: heading)
        : SliverToBoxAdapter(child: heading);
  }
}

class _ChapterList extends StatelessWidget {
  static final _numberedTitle = RegExp(
    r'^第\s*[0-9０-９〇零一二三四五六七八九十百千万两]+\s*[话話章节回卷]',
  );
  final LibraryReadingSession? readingSession;
  final int comicId;
  final List<Chapter> chapters;
  final int? currentChapterId;
  final String serverUrl;
  final bool descending;
  const _ChapterList({
    this.readingSession,
    required this.comicId,
    required this.chapters,
    this.currentChapterId,
    required this.serverUrl,
    required this.descending,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final text = Theme.of(context).textTheme;
    final compact =
        MediaQuery.sizeOf(context).width < 600 ||
        MediaQuery.textScalerOf(context).scale(16) > 20;
    return SliverPadding(
      padding: const EdgeInsets.only(bottom: AppSpacing.xl),
      sliver: SliverList.builder(
        itemCount: chapters.length,
        itemBuilder: (ctx, i) {
          final number = descending ? chapters.length - i : i + 1;
          final ch = chapters[number - 1];
          final preview = Comic.staticUrl(serverUrl, ch.previewUrl);
          final isCurrent = ch.id == currentChapterId;
          final title = displayTitle(ch.title).trim();
          final metadata = [
            if (title.isNotEmpty && !_numberedTitle.hasMatch(title))
              '第 $number 话',
            if (ch.imageCount != null) '${ch.imageCount} 张',
          ];
          final marker = Text('上次读到这里', style: text.labelMedium);
          return Material(
            color: isCurrent ? c.surface2 : Colors.transparent,
            child: InkWell(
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
              child: Container(
                constraints: const BoxConstraints(
                  minHeight: kMinInteractiveDimension,
                ),
                decoration: BoxDecoration(
                  border: Border(bottom: BorderSide(color: c.border)),
                ),
                padding: EdgeInsets.symmetric(
                  vertical: AppSpacing.sm,
                  horizontal: compact ? AppSpacing.xs : AppSpacing.sm,
                ),
                child: Row(
                  children: [
                    if (preview != null) ...[
                      ClipRRect(
                        borderRadius: BorderRadius.circular(kRadiusThumb),
                        child: SizedBox(
                          width: compact ? 60 : 80,
                          height: 48,
                          child: DisplayNetworkImage(
                            preview,
                            errorBuilder: (_, _, _) =>
                                Icon(Icons.image_outlined, color: c.text2),
                          ),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                    ],
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          OverflowTooltip(
                            child: Text(
                              title.isEmpty ? '第 $number 话' : title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: text.bodyMedium?.copyWith(
                                fontWeight: isCurrent
                                    ? FontWeight.w600
                                    : FontWeight.w400,
                              ),
                            ),
                          ),
                          if (metadata.isNotEmpty || (isCurrent && compact))
                            Wrap(
                              spacing: AppSpacing.xs,
                              children: [
                                if (metadata.isNotEmpty)
                                  Text(
                                    metadata.join(' · '),
                                    style: text.bodySmall,
                                  ),
                                if (isCurrent && compact) marker,
                              ],
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(width: AppSpacing.xs),
                    if (isCurrent && !compact) ...[
                      marker,
                      const SizedBox(width: AppSpacing.xs),
                    ],
                    Icon(
                      isCurrent ? Icons.bookmark : Icons.chevron_right,
                      color: isCurrent ? c.accent : c.text2,
                      size: ControlSize.actionIcon,
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}
