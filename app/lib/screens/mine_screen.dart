import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/comics_providers.dart';
import '../widgets/section_tabs.dart';
import '../widgets/reading_lists.dart';

class MineScreen extends ConsumerStatefulWidget {
  const MineScreen({super.key});

  @override
  ConsumerState<MineScreen> createState() => _MineScreenState();
}

class _MineScreenState extends ConsumerState<MineScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _controller;
  int _lastTab = 0;

  @override
  void initState() {
    super.initState();
    _controller = TabController(
      length: _labels.length,
      vsync: this,
      animationDuration: SectionTabs.duration,
    );
    _controller.addListener(() {
      // 切 tab 时后台刷新对应列表，避免展示旧状态
      if (_controller.index != _lastTab) {
        _lastTab = _controller.index;
        switch (_controller.index) {
          case 0:
            ref.invalidate(recentReadingProvider);
            break;
          case 1:
            ref.invalidate(favoritesProvider);
            break;
          case 2:
            ref.invalidate(favoriteAuthorsProvider);
            break;
        }
      }
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  static const _labels = ['最近阅读', '收藏', '收藏作者'];
  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      bottom: false,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 4, 8, 8),
            child: ListenableBuilder(
              listenable: _controller,
              builder: (context, _) => SectionTabs(
                labels: _labels,
                index: _controller.index,
                page: _controller.animation,
                onSelected: (i) => _controller.animateTo(
                  i,
                  curve: SectionTabs.curve,
                  duration: MediaQuery.disableAnimationsOf(context)
                      ? Duration.zero
                      : SectionTabs.duration,
                ),
              ),
            ),
          ),
          Expanded(
            child: TabBarView(
              controller: _controller,
              children: const [
                RecentReadingList(),
                FavoritesList(),
                FavoriteAuthorsList(),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}
