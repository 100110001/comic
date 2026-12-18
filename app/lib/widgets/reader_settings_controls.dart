import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/settings_provider.dart';
import '../theme.dart';
import '../platform.dart';

/// 两处入口共用选项与保存路径，compact 只改变排版。
class ReaderSettingsControls extends ConsumerStatefulWidget {
  const ReaderSettingsControls({
    super.key,
    this.compact = false,
    this.bookPreferences,
    this.saveBook,
  });
  final ReaderPreferences? bookPreferences;
  final Future<void> Function(ReaderPreferences)? saveBook;
  final bool compact;

  @override
  ConsumerState<ReaderSettingsControls> createState() =>
      _ReaderSettingsControlsState();
}

class _ReaderSettingsControlsState
    extends ConsumerState<ReaderSettingsControls> {
  bool _saving = false;

  Future<void> _save(Future<void> Function() operation) async {
    setState(() => _saving = true);
    try {
      await operation();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(
          context,
        ).showSnackBar(const SnackBar(content: Text('阅读设置保存失败，请重试')));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _update(ReaderPreferences Function(ReaderPreferences) change) => _save(
    () => widget.bookPreferences != null
        ? widget.saveBook!(change(widget.bookPreferences!))
        : ref.read(readerPreferencesProvider.notifier).update(change),
  );

  @override
  Widget build(BuildContext context) {
    final prefs =
        widget.bookPreferences ??
        ref.watch<ReaderPreferences>(readerPreferencesProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (isDesktopAt(MediaQuery.sizeOf(context).width)) ...[
          _row(
            '阅读模式',
            '仅用于桌面；手机始终上下连续阅读',
            _choices(
              readerModeLabels,
              prefs.mode,
              (value) => _update((p) => p.copyWith(mode: value)),
            ),
          ),
          if (!widget.compact) const Divider(height: 1),
          _row(
            '翻页方向',
            '控制分页顺序、左右滑动与方向键',
            _choices(
              readingDirectionLabels,
              prefs.direction,
              (value) => _update((p) => p.copyWith(direction: value)),
            ),
          ),
          if (!widget.compact) const Divider(height: 1),
          _row(
            '页面适配',
            '用于单页与双页；连续阅读可在阅读面板调整缩放',
            _choices(
              readerFitLabels,
              prefs.fit,
              (value) => _update((p) => p.copyWith(fit: value)),
            ),
          ),
          if (!widget.compact) const Divider(height: 1),
        ],
        _row(
          '阅读背景',
          '只调整阅读画布，工具栏沿用应用主题',
          _choices(
            readerBackgroundLabels,
            prefs.background,
            (value) => _update((p) => p.copyWith(background: value)),
          ),
        ),
      ],
    );
  }

  Widget _row(String title, String description, Widget control) => Padding(
    padding: EdgeInsets.symmetric(
      vertical: widget.compact ? AppSpacing.xs : AppSpacing.lg,
    ),
    child: LayoutBuilder(
      builder: (context, constraints) {
        final label = Text(
          title,
          style: Theme.of(
            context,
          ).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w500),
        );
        if (widget.compact) {
          final caption = Tooltip(message: description, child: label);
          if (constraints.maxWidth >= 360 &&
              MediaQuery.textScalerOf(context).scale(16) <= 18) {
            return Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                SizedBox(width: 76, child: caption),
                const SizedBox(width: AppSpacing.sm),
                Expanded(child: control),
              ],
            );
          }
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              caption,
              const SizedBox(height: AppSpacing.xxs),
              control,
            ],
          );
        }
        final descriptionLabel = Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            label,
            const SizedBox(height: AppSpacing.xxs),
            Text(description, style: Theme.of(context).textTheme.bodySmall),
          ],
        );
        if (constraints.maxWidth >= 600 &&
            MediaQuery.textScalerOf(context).scale(16) <= 18) {
          return Row(
            children: [
              Expanded(child: descriptionLabel),
              const SizedBox(width: AppSpacing.lg),
              Flexible(child: control),
            ],
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            descriptionLabel,
            const SizedBox(height: AppSpacing.sm),
            control,
          ],
        );
      },
    ),
  );

  Widget _choices<T>(
    Map<T, String> labels,
    T selected,
    ValueChanged<T> onChanged,
  ) {
    final c = context.appColors;
    return Wrap(
      spacing: widget.compact ? AppSpacing.xxs : AppSpacing.xs,
      runSpacing: AppSpacing.xs,
      children: [
        for (final option in labels.entries)
          ChoiceChip(
            label: Text(option.value),
            labelPadding: widget.compact
                ? const EdgeInsets.symmetric(horizontal: AppSpacing.xxs)
                : null,
            selected: selected == option.key,
            showCheckmark: false,
            selectedColor: c.accent.withValues(alpha: 0.14),
            labelStyle: Theme.of(context).textTheme.labelMedium?.copyWith(
              color: selected == option.key ? c.accent : c.text2,
            ),
            onSelected: _saving ? null : (_) => onChanged(option.key),
          ),
      ],
    );
  }
}
