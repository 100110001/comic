import '../theme.dart';
import 'package:flutter/material.dart';

/// 连续阅读的会话缩放。滑杆、按钮和手势共用同一范围。
class ReaderZoomControls extends StatelessWidget {
  const ReaderZoomControls({
    super.key,
    required this.zoom,
    required this.mobile,
    required this.onChanged,
  });

  static const minZoom = 0.5;
  static const maxZoom = 3.0;
  final double zoom;
  final bool mobile;
  final ValueChanged<double> onChanged;

  @override
  Widget build(BuildContext context) {
    final percentage = '${(zoom * 100).round()}%';
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('画面缩放：$percentage', style: Theme.of(context).textTheme.titleSmall),
        Slider(
          key: const ValueKey('reader-zoom'),
          value: zoom,
          min: minZoom,
          max: maxZoom,
          divisions: 50,
          label: percentage,
          onChanged: onChanged,
        ),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            OutlinedButton.icon(
              onPressed: zoom > minZoom ? () => onChanged(zoom - 0.1) : null,
              icon: const Icon(Icons.remove),
              label: const Text('缩小'),
            ),
            OutlinedButton.icon(
              onPressed: zoom < maxZoom ? () => onChanged(zoom + 0.1) : null,
              icon: const Icon(Icons.add),
              label: const Text('放大'),
            ),
            TextButton(
              onPressed: () => onChanged(1),
              child: const Text('恢复默认大小'),
            ),
          ],
        ),
        const SizedBox(height: AppSpacing.xs),
        Text(
          mobile ? '双指捏合缩放，放大后可横向拖动' : 'Ctrl + 滚轮缩放，放大后可横向拖动',
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ],
    );
  }
}
