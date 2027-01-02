import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'press_feedback.dart';

/// 书库直接跟随翻页进度，阅读面板在切换内容时平移短线。
class SectionTabs extends StatelessWidget {
  const SectionTabs({
    super.key,
    required this.labels,
    required this.index,
    required this.onSelected,
    this.icons,
    this.page,
  });

  final List<String> labels;
  final List<IconData>? icons;
  final int index;
  final ValueChanged<int> onSelected;
  final Animation<double>? page;
  static const duration = Duration(milliseconds: 265);
  static const curve = Cubic(.33, 1, .67, 1);

  Widget _tab(BuildContext context, int i) {
    final selected = index == i;
    final c = context.appColors;
    final color = selected ? c.text1 : c.text2;
    final text = Text(labels[i], textAlign: TextAlign.center);
    return Expanded(
      child: Semantics(
        button: true,
        selected: selected,
        child: PressFeedback(
          child: InkWell(
            onTap: () => onSelected(i),
            child: Container(
              alignment: Alignment.center,
              constraints: const BoxConstraints(
                minHeight: kMinInteractiveDimension,
              ),
              padding: const EdgeInsets.symmetric(horizontal: 2, vertical: 6),
              child: AnimatedDefaultTextStyle(
                duration: MediaQuery.disableAnimationsOf(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 160),
                style: Theme.of(context).textTheme.bodyMedium!.copyWith(
                  fontSize: 16,
                  fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
                  color: color,
                ),
                child: icons == null
                    ? text
                    : Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        spacing: 8,
                        children: [
                          Icon(icons![i], size: ControlSize.icon, color: color),
                          Flexible(child: text),
                        ],
                      ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final reduce = MediaQuery.disableAnimationsOf(context);
      final width = box.maxWidth / labels.length;
      Widget marker(double position) {
        final length =
            24.0 +
            (page == null || reduce
                ? 0
                : 38 * math.sin(position * math.pi).abs());
        return Positioned(
          bottom: 0,
          left: width * (position + .5) - length / 2,
          child: IgnorePointer(
            child: Container(
              key: const ValueKey('section-tab-indicator'),
              height: 3,
              width: length,
              decoration: BoxDecoration(
                color: context.appColors.text1,
                borderRadius: BorderRadius.circular(3),
              ),
            ),
          ),
        );
      }

      return GestureDetector(
        onHorizontalDragEnd: (event) {
          final i = (event.localPosition.dx / width).floor().clamp(
            0,
            labels.length - 1,
          );
          if (i != index) onSelected(i);
        },
        child: Stack(
          children: [
            Row(
              children: [
                for (var i = 0; i < labels.length; i++) _tab(context, i),
              ],
            ),
            if (page != null)
              AnimatedBuilder(
                animation: page!,
                builder: (context, _) => marker(page!.value),
              )
            else
              TweenAnimationBuilder<double>(
                duration: reduce ? Duration.zero : duration,
                curve: curve,
                tween: Tween(end: index.toDouble()),
                builder: (context, position, _) => marker(position),
              ),
          ],
        ),
      );
    },
  );
}
