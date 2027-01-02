import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/comic.dart';
import '../providers/comics_providers.dart';
import '../providers/personal_library.dart';
import '../providers/library_filters.dart';
import '../providers/server_provider.dart';
import '../widgets/comic_grid.dart';
import 'detail_screen.dart';
import '../widgets/choice_strip.dart';
import '../platform.dart';
import '../theme.dart';
import '../widgets/press_feedback.dart';
import '../widgets/side_panel.dart';
import '../widgets/page_heading.dart';

Future<void> showLibraryFilters(BuildContext context, WidgetRef ref) async {
  final filters = ref.read(libraryFiltersProvider);
  final generation = ref.read(serverSessionProvider).generation;
  final initialSort = ref.read(librarySortProvider);
  var sort = initialSort;
  final mobile = !isDesktopAt(MediaQuery.sizeOf(context).width);
  Widget content(BuildContext ctx) => SidePanel(
    desktop: !mobile,
    child: Column(
      children: [
        PanelHeader(
          title: const Text('排序和筛选'),
          onClose: () => Navigator.pop(ctx),
        ),
        Expanded(
          child: DiscoveryScreen(initial: filters, onSort: (v) => sort = v),
        ),
      ],
    ),
  );
  final LibraryFilters? value;
  if (mobile) {
    value = await showModalBottomSheet<LibraryFilters>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: false,
      backgroundColor: Colors.transparent,
      builder: (ctx) => ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.sizeOf(ctx).height * SidePanel.heightFactor,
        ),
        child: content(ctx),
      ),
    );
  } else {
    value = await showDialog<LibraryFilters>(
      context: context,
      builder: (ctx) => Align(
        alignment: Alignment.centerRight,
        child: SizedBox(width: SidePanel.width, child: content(ctx)),
      ),
    );
  }
  if (context.mounted &&
      value != null &&
      generation == ref.read(serverSessionProvider).generation) {
    if (sort != initialSort) {
      ref.read(librarySortProvider.notifier).select(sort);
    }
    ref.read(libraryFiltersProvider.notifier).apply(value);
  }
}

class DiscoveryScreen extends ConsumerStatefulWidget {
  const DiscoveryScreen({
    super.key,
    this.author,
    this.onSort,
    this.initial = const LibraryFilters(),
  });
  final ValueChanged<LibrarySort>? onSort;
  final LibraryFilters initial;
  final String? author;
  @override
  ConsumerState<DiscoveryScreen> createState() => _DiscoveryState();
}

class _DiscoveryState extends ConsumerState<DiscoveryScreen> {
  late LibrarySort sort = ref.read(librarySortProvider);
  late ReadingState? status = widget.initial.status;
  late int days = widget.initial.days;
  @override
  Widget build(BuildContext context) {
    final author = widget.author;
    final query = (
      keyword: '',
      author: author,
      sort: author == null ? LibrarySort.updated : null,
      seed: null,
    );
    final filters = LibraryFilters(status: status, days: days);
    final catalog = widget.onSort != null
        ? const AsyncData<List<Comic>>([])
        : filterBooks(ref, query, filters);
    final books = catalog.value ?? const <Comic>[];
    final authors = author == null
        ? null
        : ref.watch(currentFavoriteAuthorsProvider);
    final saved = authors?.value?.any((e) => e.author == author) ?? false;
    final panel = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (widget.onSort != null) ...[
          ChoiceRow(
            '排序',
            ChoiceStrip(
              labels: const {
                LibrarySort.random: '随便看看',
                LibrarySort.updated: '更新优先',
                LibrarySort.recent: '最近入库',
              },
              value: sort,
              icons: const [
                Icons.shuffle,
                Icons.update,
                Icons.library_books_outlined,
              ],
              onChanged: (v) {
                setState(() => sort = v);
              },
            ),
          ),
          const SizedBox(height: 16),
        ],
        ChoiceRow(
          '阅读状态',
          ChoiceStrip<ReadingState?>(
            labels: {
              null: '全部',
              for (final v in ReadingState.values) v: v.label,
            },
            value: status,
            icons: const [Icons.apps, Icons.book_outlined, Icons.done_all],
            onChanged: (v) => setState(() => status = v),
          ),
        ),
        const SizedBox(height: 16),

        ChoiceRow(
          '更新范围',
          ChoiceStrip(
            labels: const {
              0: '全部',
              3: '3 天',
              7: '7 天',
              14: '14 天',
              30: '30 天',
              90: '90 天',
            },
            value: days,
            onChanged: (v) => setState(() => days = v),
          ),
        ),
      ],
    );
    if (widget.onSort != null) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Flexible(
            fit: FlexFit.tight,
            child: SingleChildScrollView(
              padding: EdgeInsets.symmetric(
                horizontal: SidePanel.inset(context),
                vertical: 16,
              ),
              child: panel,
            ),
          ),
          const Divider(height: 1),
          Padding(
            padding: EdgeInsets.symmetric(
              horizontal: SidePanel.inset(context),
              vertical: 16,
            ),
            child: LayoutBuilder(
              builder: (context, box) {
                final stack =
                    box.maxWidth <
                    MediaQuery.textScalerOf(context).scale(14) * 14 + 60;
                final canClear =
                    filters.active ||
                    widget.initial.active ||
                    sort != LibrarySort.random ||
                    ref.read(librarySortProvider) != LibrarySort.random;
                final clear = OutlinedButton(
                  onPressed: !canClear
                      ? null
                      : () {
                          widget.onSort!(LibrarySort.random);
                          Navigator.pop(context, const LibraryFilters());
                        },
                  child: const Text('清空筛选'),
                ).withFeedback();
                final apply = FilledButton(
                  onPressed: () {
                    widget.onSort!(sort);
                    Navigator.pop(
                      context,
                      LibraryFilters(status: status, days: days),
                    );
                  },
                  child: const Text('应用筛选'),
                ).withFeedback();
                return stack
                    ? Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [clear, const SizedBox(height: 6), apply],
                      )
                    : Row(
                        children: [
                          clear,
                          const SizedBox(width: 10),
                          Expanded(child: apply),
                        ],
                      );
              },
            ),
          ),
        ],
      );
    }
    return Scaffold(
      appBar: AppBar(
        title: author == null
            ? const Text('筛选书库')
            : HeadingLabel(title: author, subtitle: '${books.length} 部作品'),
        actions: [
          if (author != null)
            IconButton(
              icon: Icon(
                saved ? Icons.star : Icons.star_border,
                color: saved ? context.appColors.star : context.appColors.text2,
              ),
              tooltip: saved ? '取消收藏作者' : '收藏作者',
              onPressed:
                  authors?.value == null ||
                      ref.watch(favoriteMutationsProvider).authorBusy(author)
                  ? null
                  : () async {
                      try {
                        await ref
                            .read(favoriteMutationsProvider.notifier)
                            .setAuthorFavorite(
                              author: author,
                              favorited: !saved,
                            );
                      } catch (_) {
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('更新作者收藏失败')),
                          );
                        }
                      }
                    },
            ),
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: '刷新作品',
            onPressed: () => ref.invalidate(catalogProvider(query)),
          ),
        ],
      ),
      body: Column(
        children: [
          if (author == null)
            ConstrainedBox(
              constraints: BoxConstraints(
                maxHeight: MediaQuery.sizeOf(context).height * .45,
              ),
              child: SingleChildScrollView(child: panel),
            ),
          if (author == null)
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceEvenly,
              children: [
                Text('${books.length} 部作品'),
                TextButton(
                  onPressed: () => setState(() {
                    status = null;
                    days = 0;
                  }),
                  child: const Text('清空筛选'),
                ).withFeedback(),
              ],
            ),
          Expanded(
            child: catalog.hasError
                ? Center(
                    child: TextButton(
                      onPressed: () {
                        ref.invalidate(catalogProvider(query));
                        ref.invalidate(
                          personalProvider(ref.read(serverSessionProvider).url),
                        );
                      },
                      child: const Text('加载失败，点击重试'),
                    ).withFeedback(),
                  )
                : ComicGrid(
                    comics: books,
                    loading: catalog.isLoading,
                    emptyMessage: '没有符合条件的作品',
                    onTap: (comic) => Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => DetailScreen(comicId: comic.id),
                      ),
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}
