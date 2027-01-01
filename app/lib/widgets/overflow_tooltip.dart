import 'package:material_ui/material_ui.dart';

import '../platform.dart';

/// 只在手机长按时提供截断文字的全文，桌面无需额外测量。
class OverflowTooltip extends StatelessWidget {
  const OverflowTooltip({super.key, required this.child});

  final Text child;

  @override
  Widget build(BuildContext context) {
    if (!isMobilePlatform || !TooltipVisibility.of(context)) return child;
    return LayoutBuilder(
      builder: (context, constraints) {
        final text = child.data;
        if (text == null || text.isEmpty || !constraints.hasBoundedWidth) {
          return child;
        }
        final painter = TextPainter(
          text: TextSpan(
            text: text,
            style: DefaultTextStyle.of(context).style.merge(child.style),
          ),
          maxLines: 1,
          ellipsis: '…',
          textDirection: Directionality.of(context),
          textScaler: MediaQuery.textScalerOf(context),
          locale: Localizations.maybeLocaleOf(context),
        )..layout(maxWidth: constraints.maxWidth);
        final truncated = painter.didExceedMaxLines;
        painter.dispose();
        return truncated
            ? Tooltip(message: text, excludeFromSemantics: true, child: child)
            : child;
      },
    );
  }
}
