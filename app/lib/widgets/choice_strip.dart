import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import '../platform.dart';
import 'press_feedback.dart';

/// 选项共用等宽滑块。窄容器中图标移至文字上方，大字号时按内容换行。
class ChoiceStrip<T> extends StatelessWidget {
  const ChoiceStrip({
    super.key,
    required this.labels,
    required this.value,
    required this.onChanged,
    this.icons = const [],
    this.iconBuilder,
  });
  final Map<T, String> labels;
  final List<IconData> icons;
  final Widget Function(T value)? iconBuilder;
  final T value;
  final ValueChanged<T>? onChanged;
  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final entries = labels.entries.toList();
    final index = entries.indexWhere((e) => e.key == value);
    final n = entries.length;
    final mobile = !isDesktopAt(MediaQuery.sizeOf(context).width);
    return ControlHitArea(
      child: Material(
        color: c.surface2,
        borderRadius: BorderRadius.circular(kRadiusCard),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.inset),
          child: LayoutBuilder(
            builder: (context, box) {
              final width = box.maxWidth / n;
              final font = MediaQuery.textScalerOf(context).scale(14);
              final hasIcons = icons.isNotEmpty || iconBuilder != null;
              final vertical =
                  hasIcons &&
                  (mobile
                      ? width < font * 4 + 28
                      : (n >= 4 && box.maxWidth < 480) ||
                            width < font * 4 + 30);
              final minWidth = (font * (hasIcons ? 4 : 2) + 6).clamp(
                mobile ? kMinInteractiveDimension : 0.0,
                double.infinity,
              );
              final wrap = width < minWidth;
              Widget button(int i) {
                final entry = entries[i];
                final selected = i == index;
                final icon =
                    iconBuilder?.call(entry.key) ??
                    (icons.isEmpty
                        ? null
                        : Icon(
                            icons[i],
                            size: ControlSize.icon,
                            color: selected ? c.text1 : c.text2,
                          ));
                final text = Text(
                  entry.value,
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    height: mobile ? 1.33 : 1.5,
                    letterSpacing: 0,
                    fontSize: 14,
                    color: selected ? c.text1 : c.text2,
                  ),
                );
                return Semantics(
                  selected: selected,
                  button: true,
                  child: PressFeedback(
                    enabled: onChanged != null,
                    child: InkWell(
                      hoverColor: Colors.transparent,
                      borderRadius: BorderRadius.circular(kRadiusButton),
                      onTap: onChanged == null
                          ? null
                          : () => onChanged!(entry.key),
                      child: Container(
                        alignment: Alignment.center,
                        constraints: BoxConstraints(
                          minHeight: mobile && vertical
                              ? (wrap ? 48 : 44)
                              : ControlSize.segment,
                        ),
                        padding: EdgeInsets.all(mobile ? 1 : AppSpacing.inset),
                        decoration: wrap && selected
                            ? BoxDecoration(
                                color: c.segmentSelected,
                                borderRadius: BorderRadius.circular(
                                  kRadiusButton,
                                ),
                              )
                            : null,
                        child: icon == null
                            ? text
                            : vertical
                            ? Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  icon,
                                  const SizedBox(height: AppSpacing.xxs),
                                  text,
                                ],
                              )
                            : Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [
                                  icon,
                                  SizedBox(
                                    width: mobile ? 4 : AppSpacing.tight,
                                  ),
                                  Flexible(child: text),
                                ],
                              ),
                      ),
                    ),
                  ),
                );
              }

              if (wrap) {
                final columns = box.maxWidth <= font * 9
                    ? 1
                    : mobile && n == 6 && box.maxWidth >= minWidth * 3
                    ? 3
                    : 2;
                return Wrap(
                  children: [
                    for (var i = 0; i < n; i++)
                      SizedBox(width: box.maxWidth / columns, child: button(i)),
                  ],
                );
              }
              return GestureDetector(
                onHorizontalDragEnd: onChanged == null
                    ? null
                    : (details) {
                        final i = (details.localPosition.dx / width)
                            .floor()
                            .clamp(0, n - 1);
                        onChanged!(entries[i].key);
                      },
                child: Stack(
                  children: [
                    if (index >= 0)
                      Positioned.fill(
                        child: AnimatedAlign(
                          alignment: Alignment(
                            n == 1 ? 0 : 2 * index / (n - 1) - 1,
                            0,
                          ),
                          duration: MediaQuery.disableAnimationsOf(context)
                              ? Duration.zero
                              : const Duration(milliseconds: 180),
                          curve: Curves.easeOut,
                          child: FractionallySizedBox(
                            widthFactor: 1 / n,
                            heightFactor: 1,
                            child: DecoratedBox(
                              decoration: BoxDecoration(
                                color: c.segmentSelected,
                                borderRadius: BorderRadius.circular(
                                  kRadiusButton,
                                ),
                                boxShadow: const [
                                  BoxShadow(
                                    color: Color(0x18000000),
                                    blurRadius: 3,
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                    Row(
                      children: [
                        for (var i = 0; i < n; i++) Expanded(child: button(i)),
                      ],
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}

class ChoiceRow extends StatelessWidget {
  const ChoiceRow(this.title, this.control, {super.key});
  final String title;
  final Widget control;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final label = Text(title, style: Theme.of(context).textTheme.labelMedium);
      if (box.maxWidth >= 540 &&
          MediaQuery.textScalerOf(context).scale(14) <= 16) {
        return Row(
          children: [
            SizedBox(width: 96, child: label),
            Expanded(child: control),
          ],
        );
      }
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [label, const SizedBox(height: 8), control],
      );
    },
  );
}
