import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/settings_provider.dart';
import 'choice_strip.dart';
import 'press_feedback.dart';
import 'side_panel.dart';
import '../platform.dart';
import '../theme.dart';

extension ReaderCanvasColor on ReaderBackground {
  Color resolve(BuildContext context) => switch (this) {
    ReaderBackground.theme => context.appColors.readerBg,
    ReaderBackground.dark => Colors.black,
    ReaderBackground.gray => const Color(0xff35383d),
    ReaderBackground.paper => const Color(0xffeee8da),
  };
}

/// 两处入口共用选项与保存路径，compact 只改变排版。
class ReaderSettingsControls extends ConsumerStatefulWidget {
  const ReaderSettingsControls({
    super.key,
    this.compact = false,
    this.zoomControls,
  });
  final bool compact;
  final Widget? zoomControls;

  @override
  ConsumerState<ReaderSettingsControls> createState() =>
      _ReaderSettingsControlsState();
}

class _ReaderSettingsControlsState
    extends ConsumerState<ReaderSettingsControls> {
  bool _saving = false;

  @override
  Widget build(BuildContext context) {
    final prefs = ref.watch<ReaderPreferences>(readerPreferencesProvider);
    // 底部面板在窗口跨过断点后仍可操作，保存不能依赖已卸载的设置页。
    final notifier = ref.watch(readerPreferencesProvider.notifier);
    final messenger = ScaffoldMessenger.of(context);
    Future<void> update(
      ReaderPreferences Function(ReaderPreferences) change,
    ) async {
      if (mounted) setState(() => _saving = true);
      try {
        await notifier.update(change);
      } catch (_) {
        if (messenger.mounted) {
          messenger.showSnackBar(const SnackBar(content: Text('阅读设置保存失败，请重试')));
        }
      } finally {
        if (mounted) setState(() => _saving = false);
      }
    }

    final desktop = isDesktopAt(MediaQuery.sizeOf(context).width);
    final continuous =
        prefs.effectiveMode(desktop: desktop) == ReaderMode.continuous;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: widget.compact
          ? 20
          : desktop
          ? 16
          : 0,
      children: [
        _row(
          '阅读模式',
          _choices(
            readerModeLabels,
            [
              desktop
                  ? Icons.desktop_windows_outlined
                  : Icons.smartphone_outlined,
              Icons.crop_portrait,
              Icons.menu_book_outlined,
              Icons.view_day_outlined,
            ],
            prefs.mode,
            (value) => update((p) => p.copyWith(mode: value)),
          ),
        ),
        if (continuous && widget.zoomControls != null) widget.zoomControls!,
        if (!continuous) ...[
          _row(
            '翻页方向',
            _choices(
              readingDirectionLabels,
              const [Icons.arrow_forward, Icons.arrow_back],
              prefs.direction,
              (value) => update((p) => p.copyWith(direction: value)),
            ),
          ),
          _row(
            '页面适配',
            _choices(
              readerFitLabels,
              const [
                Icons.fit_screen_outlined,
                Icons.swap_horiz,
                Icons.aspect_ratio,
              ],
              prefs.fit,
              (value) => update((p) => p.copyWith(fit: value)),
            ),
          ),
        ],
        _row(
          '阅读背景',
          ChoiceStrip<ReaderBackground>(
            labels: readerBackgroundLabels,
            value: prefs.background,
            onChanged: _saving
                ? null
                : (value) => update((p) => p.copyWith(background: value)),
            iconBuilder: (value) => Container(
              width: ControlSize.icon,
              height: ControlSize.icon,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(
                  color: context.appColors.text2.withValues(alpha: .65),
                ),
                color: value.resolve(context),
                gradient: value == ReaderBackground.theme
                    ? const LinearGradient(
                        begin: Alignment(-1, -.4),
                        end: Alignment(1, .4),
                        colors: [Colors.white, Color(0xff353539)],
                        stops: [.5, .5],
                      )
                    : null,
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _row<T>(String title, ChoiceStrip<T> control) {
    if (!widget.compact && !isDesktopAt(MediaQuery.sizeOf(context).width)) {
      return _MobileChoice<T>(title, control);
    }
    if (!widget.compact) return ChoiceRow(title, control);
    return Column(
      spacing: 10,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          title,
          style: Theme.of(context).textTheme.bodyMedium
              ?.copyWith(fontWeight: FontWeight.w500),
        ),
        control,
      ],
    );
  }

  ChoiceStrip<T> _choices<T>(
    Map<T, String> labels,
    List<IconData> icons,
    T selected,
    ValueChanged<T> onChanged,
  ) => ChoiceStrip(
    labels: labels,
    icons: icons,
    value: selected,
    onChanged: _saving ? null : onChanged,
  );
}

class _MobileChoice<T> extends StatelessWidget {
  const _MobileChoice(this.title, this.control);
  final String title;
  final ChoiceStrip<T> control;

  Future<void> _choose(BuildContext context) async {
    final selected = await showModalBottomSheet<T>(
      context: context,
      useSafeArea: true,
      showDragHandle: false,
      isScrollControlled: true,
      constraints: const BoxConstraints(maxWidth: 640),
      backgroundColor: context.appColors.surface1,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(18)),
      ),
      builder: (context) => SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            PanelHeader(
              title: Text(title),
              showDivider: false,
              onClose: () => Navigator.pop(context),
            ),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(12, 0, 12, 16),
                child: Column(
                  children: [
                    for (final (i, entry) in control.labels.entries.indexed)
                      PressFeedback(
                        scale: 1,
                        child: ListTile(
                          selected: entry.key == control.value,
                          selectedColor: context.appColors.text1,
                          selectedTileColor: context.appColors.surface2,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(kRadiusCard),
                          ),
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: 8,
                          ),
                          horizontalTitleGap: 12,
                          minTileHeight: kMinInteractiveDimension,
                          minLeadingWidth: 20,
                          leading:
                              control.iconBuilder?.call(entry.key) ??
                              Icon(
                                control.icons[i],
                                size: ControlSize.actionIcon,
                              ),
                          title: Text(
                            entry.value,
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: entry.key == control.value
                                  ? FontWeight.w500
                                  : FontWeight.w400,
                            ),
                          ),
                          trailing: entry.key == control.value
                              ? const Icon(Icons.check, size: 20)
                              : null,
                          onTap: () => Navigator.pop(context, entry.key),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
    if (selected != null && selected != control.value) {
      control.onChanged?.call(selected);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final text = Theme.of(context).textTheme;
    return PressFeedback(
      scale: 1,
      enabled: control.onChanged != null,
      child: InkWell(
        onTap: control.onChanged == null ? null : () => _choose(context),
        child: Container(
          alignment: Alignment.centerLeft,
          constraints: const BoxConstraints(
            minHeight: kMinInteractiveDimension,
          ),
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: SizedBox(
            width: double.infinity,
            child: Wrap(
              spacing: 12,
              runSpacing: 4,
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(title, style: text.bodyMedium),
                Row(
                  mainAxisSize: MainAxisSize.min,
                  spacing: 6,
                  children: [
                    if (control.iconBuilder != null)
                      control.iconBuilder!(control.value),
                    Flexible(
                      child: Text(
                        control.labels[control.value]!,
                        style: text.bodySmall,
                      ),
                    ),
                    Icon(
                      Icons.chevron_right,
                      color: c.text2,
                      size: ControlSize.actionIcon,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
