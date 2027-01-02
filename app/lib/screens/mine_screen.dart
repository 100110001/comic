import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/comics_providers.dart';
import '../theme.dart';
import '../widgets/press_feedback.dart';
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
      animationDuration: _duration,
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
  static const _duration = Duration(milliseconds: 265);

  Widget _tab(BuildContext context, int index) {
    final selected = _controller.index == index;
    final c = context.appColors;
    final reduce = MediaQuery.disableAnimationsOf(context);
    return Expanded(
      child: Semantics(
        button: true,
        selected: selected,
        child: PressFeedback(
          child: InkWell(
            onTap: () => _controller.animateTo(
              index,
              duration: reduce ? Duration.zero : _duration,
              curve: const Cubic(.33, 1, .67, 1),
            ),
            child: Container(
              alignment: Alignment.center,
              constraints: const BoxConstraints(
                minHeight: kMinInteractiveDimension,
              ),
              padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 6),
              child: AnimatedDefaultTextStyle(
                duration: reduce
                    ? Duration.zero
                    : const Duration(milliseconds: 160),
                style: Theme.of(context).textTheme.bodyMedium!.copyWith(
                  fontSize: 16,
                  fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
                  color: selected ? c.text1 : c.text2,
                ),
                child: Text(_labels[index], textAlign: TextAlign.center),
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _tabs(BuildContext context, BoxConstraints box) {
    final reduce = MediaQuery.disableAnimationsOf(context);
    final width = box.maxWidth / _labels.length;
    return Stack(
      children: [
        ListenableBuilder(
          listenable: _controller,
          builder: (context, _) => Row(
            children: [
              for (var i = 0; i < _labels.length; i++) _tab(context, i),
            ],
          ),
        ),
        AnimatedBuilder(
          animation: _controller.animation!,
          builder: (context, _) {
            final page = _controller.animation!.value;
            final marker =
                24.0 + (reduce ? 0 : 38 * math.sin(page * math.pi).abs());
            return Positioned(
              bottom: 0,
              left: width * (page + .5) - marker / 2,
              child: IgnorePointer(
                child: Container(
                  key: const ValueKey('mine-tab-indicator'),
                  height: 3,
                  width: marker,
                  decoration: BoxDecoration(
                    color: context.appColors.text1,
                    borderRadius: BorderRadius.circular(3),
                  ),
                ),
              ),
            );
          },
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(
      bottom: false,
      child: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 4, 8, 8),
            child: LayoutBuilder(builder: _tabs),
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
