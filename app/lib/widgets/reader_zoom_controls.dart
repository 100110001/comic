import '../theme.dart';
import 'press_feedback.dart';

import 'package:material_ui/material_ui.dart';

/// 连续阅读的会话缩放。滑杆、按钮和手势共用同一范围。
class ReaderZoomControls extends StatelessWidget {
  const ReaderZoomControls({
    super.key,
    required this.zoom,
    required this.onChanged,
  });

  static const minZoom = 0.5;
  static const maxZoom = 3.0;
  final double zoom;
  final ValueChanged<double> onChanged;

  @override
  Widget build(BuildContext context) {
    final percentage = '${(zoom * 100).round()}%';
    final theme = Theme.of(context);
    final compact = ControlSize.inlineIcon(context);
    final decoration = BoxDecoration(
      color: context.appColors.surface2,
      borderRadius: BorderRadius.circular(kRadiusButton),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 4,
      children: [
        ControlHitArea(
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: 8,
            runSpacing: 8,
            children: [
              Text(
                '画面缩放',
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w500,
                ),
              ),
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Flexible(
                    child: DecoratedBox(
                      decoration: decoration,
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          IconButton(
                            style: compact,
                            tooltip: '缩小',
                            onPressed: zoom > minZoom
                                ? () => onChanged(zoom - 0.1)
                                : null,
                            icon: const Icon(Icons.remove),
                          ),
                          Flexible(
                            child: SizedBox(
                              width:
                                  MediaQuery.textScalerOf(context).scale(14) *
                                  4,
                              child: Text(
                                percentage,
                                textAlign: TextAlign.center,
                                style: theme.textTheme.labelMedium,
                              ),
                            ),
                          ),
                          IconButton(
                            style: compact,
                            tooltip: '放大',
                            onPressed: zoom < maxZoom
                                ? () => onChanged(zoom + 0.1)
                                : null,
                            icon: const Icon(Icons.add),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  DecoratedBox(
                    decoration: decoration,
                    child: IconButton(
                      style: compact,
                      tooltip: '恢复默认大小',
                      onPressed: zoom == 1 ? null : () => onChanged(1),
                      icon: const Icon(Icons.restart_alt),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        SizedBox(
          height: theme.materialTapTargetSize == MaterialTapTargetSize.padded
              ? kMinInteractiveDimension
              : ControlSize.height,
          child: SliderTheme(
            data: SliderTheme.of(context)
                .copyWith(tickMarkShape: SliderTickMarkShape.noTickMark),
            child: Slider(
              key: const ValueKey('reader-zoom'),
              padding: const EdgeInsets.symmetric(horizontal: 6),
              value: zoom,
              min: minZoom,
              max: maxZoom,
              divisions: 50,
              semanticFormatterCallback: (value) => '${(value * 100).round()}%',
              onChanged: onChanged,
            ),
          ),
        ),
      ],
    );
  }
}
