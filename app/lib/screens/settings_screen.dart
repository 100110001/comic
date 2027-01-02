import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config.dart';
import '../platform.dart';
import '../providers/update_provider.dart';
import '../providers/server_data.dart';
import '../providers/server_provider.dart';
import '../providers/settings_provider.dart';
import '../services/update_service.dart';
import '../theme.dart';
import '../widgets/reader_settings_controls.dart';
import '../widgets/press_feedback.dart';
import '../widgets/theme_picker.dart';
import '../widgets/comic_grid.dart';
import '../utils/user_error.dart';

/// 整行保留键盘与读屏操作，开关本身也支持横向拖动。
class _TraySwitch extends StatelessWidget {
  const _TraySwitch({required this.value, required this.onChanged});

  final bool value;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final theme = Theme.of(context);
    final duration = MediaQuery.disableAnimationsOf(context)
        ? Duration.zero
        : const Duration(milliseconds: 150);
    return MergeSemantics(
      child: Semantics(
        toggled: value,
        child: PressFeedback(
          scale: 1,
          child: ListTile(
            minTileHeight: ControlSize.row,
            onTap: () => onChanged(!value),
            contentPadding: EdgeInsets.zero,
            title: Text('关闭窗口时最小化到托盘', style: theme.textTheme.labelMedium),
            trailing: GestureDetector(
              excludeFromSemantics: true,
              onHorizontalDragEnd: (details) {
                final next =
                    details.localPosition.dx >= ControlSize.switchWidth / 2;
                if (next != value) onChanged(next);
              },
              child: AnimatedContainer(
                duration: duration,
                width: ControlSize.switchWidth,
                height: ControlSize.switchHeight,
                padding: const EdgeInsets.all(AppSpacing.inset),
                decoration: ShapeDecoration(
                  shape: const StadiumBorder(),
                  color: value ? c.accent : c.borderStrong,
                ),
                child: AnimatedAlign(
                  duration: duration,
                  curve: Curves.easeOut,
                  alignment: value
                      ? Alignment.centerRight
                      : Alignment.centerLeft,
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: value ? theme.colorScheme.onPrimary : c.text1,
                    ),
                    child: const SizedBox.square(
                      dimension: ControlSize.switchThumb,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

enum _ServerTestStatus { idle, testing, success, error }

class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  late final TextEditingController _serverController;
  late final Future<String> _version = _loadVersion();
  _ServerTestStatus _serverTestStatus = _ServerTestStatus.idle;
  String? _serverTestMessage;
  String? _lastVerifiedUrl;
  String? _serverSaveMessage;
  bool _serverSaving = false;
  int _serverTestSerial = 0;

  @override
  void initState() {
    super.initState();
    _serverController = TextEditingController(
      text: ref.read(serverSessionProvider).url,
    )..addListener(_onServerInputChanged);
  }

  @override
  void dispose() {
    _serverController
      ..removeListener(_onServerInputChanged)
      ..dispose();
    super.dispose();
  }

  void _onServerInputChanged() {
    _serverTestSerial++;
    if (_serverTestStatus == _ServerTestStatus.idle &&
        _serverSaveMessage == null) {
      return;
    }
    setState(() {
      _serverTestStatus = _ServerTestStatus.idle;
      _serverTestMessage = null;
      _serverSaveMessage = null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(themeModeProvider);
    final closeToTray = ref.watch(closeToTrayProvider);
    final serverSession = ref.watch(serverSessionProvider);
    final c = context.appColors;
    final canPop = Navigator.of(context).canPop();
    final desktop = isDesktopAt(MediaQuery.sizeOf(context).width);
    final gutter = ComicGrid.horizontalPadding(context);
    final appearance = _settingsGroup(
      Icons.contrast_rounded,
      isWindowsPlatform ? '外观与窗口' : '外观',
      Column(
        spacing: 12,
        children: [
          ThemePicker(
            value: themeMode,
            onChanged: (mode) => _savePreference(
              () => ref.read(themeModeProvider.notifier).setMode(mode),
            ),
          ),
          if (isWindowsPlatform)
            _TraySwitch(
              value: closeToTray,
              onChanged: (value) => _savePreference(
                () => ref.read(closeToTrayProvider.notifier).setEnabled(value),
              ),
            ),
        ],
      ),
    );
    final reader = _settingsGroup(
      Icons.menu_book_outlined,
      '阅读设置',
      const ReaderSettingsControls(),
      hint: '适用于所有漫画',
      compact: true,
    );
    final server = _settingsGroup(
      Icons.dns_outlined,
      '漫画服务器',
      _buildServerSection(c, serverSession),
    );
    final about = _settingsGroup(
      Icons.info_outline,
      '关于',
      _buildAboutSection(),
      compact: true,
    );
    return Scaffold(
      appBar: canPop ? AppBar() : null,
      body: SafeArea(
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(gutter, desktop ? 8 : 0, gutter, 16),
          child: Center(
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: desktop ? 920 : 640),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  appearance,
                  Divider(height: 1, color: c.border),
                  reader,
                  Divider(height: 1, color: c.border),
                  server,
                  Divider(height: 1, color: c.border),
                  about,
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _savePreference(Future<void> Function() save) async {
    try {
      await save();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(userMessageFor(error, fallback: '设置保存失败，请重试'))),
      );
    }
  }

  Widget _settingsGroup(
    IconData icon,
    String title,
    Widget child, {
    String? hint,
    bool compact = false,
  }) => LayoutBuilder(
    builder: (context, box) {
      final desktop = isDesktopAt(MediaQuery.sizeOf(context).width);
      final wide = desktop && box.maxWidth >= 780;
      final text = Theme.of(context).textTheme;
      final heading = Row(
        crossAxisAlignment: wide
            ? CrossAxisAlignment.start
            : CrossAxisAlignment.center,
        children: [
          Padding(
            padding: EdgeInsets.only(top: wide ? 3 : 0),
            child: Icon(
              icon,
              size: ControlSize.actionIcon,
              color: context.appColors.text2,
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Wrap(
              spacing: 8,
              runSpacing: 4,
              alignment: desktop
                  ? WrapAlignment.start
                  : WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Semantics(
                  header: true,
                  child: Text(title, style: text.titleMedium),
                ),
                if (hint != null)
                  SizedBox(
                    width: wide ? double.infinity : null,
                    child: Text(hint, style: text.bodySmall),
                  ),
              ],
            ),
          ),
        ],
      );
      return Padding(
        padding: EdgeInsets.only(
          top: desktop ? 24 : 20,
          bottom: desktop
              ? 24
              : compact
              ? 12
              : 20,
        ),
        child: wide
            ? Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(width: box.maxWidth * .22, child: heading),
                  const SizedBox(width: 32),
                  Expanded(child: child),
                ],
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                spacing: !desktop && compact ? 6 : 14,
                children: [heading, child],
              ),
      );
    },
  );

  Widget _buildServerSection(AppColors c, ServerSession session) {
    final testColor = _serverTestStatus == _ServerTestStatus.error
        ? Theme.of(context).colorScheme.error
        : _serverTestStatus == _ServerTestStatus.success
        ? c.accent
        : c.text2;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            final field = ControlHitArea(
              child: Semantics(
                label: '服务器地址',
                child: TextField(
                  controller: _serverController,
                  style: Theme.of(context).textTheme.bodySmall
                      ?.copyWith(color: c.text1),
                  textAlignVertical: TextAlignVertical.center,
                  enabled: !_serverSaving,
                  keyboardType: TextInputType.url,
                  autocorrect: false,
                  enableSuggestions: false,
                  decoration: InputDecoration(
                    hintText: 'http://192.168.1.100:8888',
                    visualDensity: VisualDensity.standard,
                    constraints: ControlSize.inputConstraints(context, 14),
                    contentPadding: ControlSize.controlPadding,
                  ),
                ),
              ),
            );
            final actions = ControlHitArea(
              child: Wrap(
                spacing: AppSpacing.xs,
                runSpacing: AppSpacing.sm,
                children: [
                  OutlinedButton.icon(
                    onPressed: _serverTestStatus == _ServerTestStatus.testing
                        ? null
                        : _testServerConnection,
                    icon: _serverTestStatus == _ServerTestStatus.testing
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.wifi_tethering),
                    label: Text(
                      _serverTestStatus == _ServerTestStatus.testing
                          ? '测试中…'
                          : '测试连接',
                    ),
                  ).withFeedback(),
                  FilledButton.icon(
                    onPressed: _serverSaving ? null : _saveServerAddress,
                    icon: _serverSaving
                        ? const SizedBox(
                            width: 16,
                            height: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.save_outlined),
                    label: Text(_serverSaving ? '保存中…' : '保存'),
                  ).withFeedback(),
                ],
              ),
            );
            if (constraints.maxWidth >= 442 &&
                MediaQuery.textScalerOf(context).scale(16) <= 18) {
              return Row(
                children: [
                  Expanded(child: field),
                  const SizedBox(width: 10),
                  actions,
                ],
              );
            }
            return Column(
              crossAxisAlignment: CrossAxisAlignment.end,
              children: [field, const SizedBox(height: 10), actions],
            );
          },
        ),
        ValueListenableBuilder(
          valueListenable: _serverController,
          builder: (context, input, _) => input.text == session.url
              ? const SizedBox.shrink()
              : Padding(
                  padding: const EdgeInsets.only(top: AppSpacing.sm),
                  child: Text(
                    '当前生效：${session.url}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
        ),
        if (_serverTestMessage != null) ...[
          const SizedBox(height: AppSpacing.sm),
          Text(
            _serverTestMessage!,
            style: TextStyle(color: testColor, fontSize: 14),
          ),
        ],
        if (_serverSaveMessage != null) ...[
          const SizedBox(height: AppSpacing.xxs),
          Text(
            _serverSaveMessage!,
            style: TextStyle(color: c.text2, fontSize: 14),
          ),
        ],
      ],
    );
  }

  Future<void> _testServerConnection() async {
    final input = _serverController.text;
    final serial = ++_serverTestSerial;
    setState(() {
      _serverTestStatus = _ServerTestStatus.testing;
      _serverTestMessage = null;
      _serverSaveMessage = null;
    });
    try {
      final normalized = normalizeServerUrl(input);
      ref.invalidate(serverConnectionTestProvider(input));
      await ref.read(serverConnectionTestProvider(input).future);
      if (!mounted ||
          serial != _serverTestSerial ||
          _serverController.text != input) {
        return;
      }
      setState(() {
        _serverTestStatus = _ServerTestStatus.success;
        _serverTestMessage = '连接成功';
        _lastVerifiedUrl = normalized;
      });
    } catch (error) {
      if (!mounted || serial != _serverTestSerial) return;
      setState(() {
        _serverTestStatus = _ServerTestStatus.error;
        _serverTestMessage = userMessageFor(error, fallback: '连接测试失败');
        _lastVerifiedUrl = null;
      });
    }
  }

  Future<void> _saveServerAddress() async {
    setState(() {
      _serverSaving = true;
      _serverSaveMessage = null;
    });
    try {
      final normalized = normalizeServerUrl(_serverController.text);
      final changed = await saveServerUrl(ref, normalized);
      if (!mounted) return;
      _serverController.value = TextEditingValue(
        text: normalized,
        selection: TextSelection.collapsed(offset: normalized.length),
      );
      final verified = _lastVerifiedUrl == normalized;
      setState(() {
        _serverSaveMessage = changed
            ? verified
                  ? '服务器地址已保存并验证'
                  : '服务器地址已保存，尚未验证连接'
            : '服务器地址未变化';
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _serverSaveMessage = userMessageFor(error, fallback: '服务器地址保存失败');
      });
    } finally {
      if (mounted) setState(() => _serverSaving = false);
    }
  }

  Widget _buildAboutSection() {
    final update = ref.watch(appUpdateProvider);
    final notifier = ref.read(appUpdateProvider.notifier);
    final busy = update.checking || update.installing;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: double.infinity,
          child: Wrap(
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              FutureBuilder<String>(
                future: _version,
                builder: (context, snap) => Text.rich(
                  TextSpan(
                    text: 'Comic ',
                    children: [
                      TextSpan(
                        text: 'v${snap.data ?? '…'}',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
              ),
              Wrap(
                spacing: AppSpacing.xs,
                runSpacing: AppSpacing.xs,
                children: [
                  if (supportsAppUpdates)
                    FilledButton.tonal(
                      style: FilledButton.styleFrom(
                        backgroundColor: context.appColors.surface2,
                        foregroundColor: context.appColors.text1,
                      ),
                      onPressed: busy ? null : notifier.check,
                      child: Text(update.checking ? '检查中…' : '检查更新'),
                    ).withFeedback(),
                  TextButton.icon(
                    onPressed: _openReleasePage,
                    icon: const Icon(Icons.open_in_new),
                    iconAlignment: IconAlignment.end,
                    label: const Text('GitHub'),
                  ).withFeedback(),
                ],
              ),
            ],
          ),
        ),
        if (busy) const LinearProgressIndicator(minHeight: 2),
        if (update.message != null) Text(update.message!),
        if (update.info != null &&
            !update.available &&
            !update.checking &&
            update.message == null)
          const Text('已是最新版本'),
        if (update.available) ...[
          Text('发现新版本 v${update.info!.latestVersion}'),
          if (update.info!.releaseNotes?.isNotEmpty == true)
            Text(update.info!.releaseNotes!),
          const SizedBox(height: AppSpacing.sm),
          FilledButton.icon(
            onPressed: busy ? null : notifier.install,
            icon: const Icon(Icons.download),
            label: const Text('下载并更新'),
          ).withFeedback(),
        ],
      ],
    );
  }

  Future<void> _openReleasePage() async {
    try {
      if (await launchUrl(
        Uri.parse(kReleasePageUrl),
        mode: LaunchMode.externalApplication,
      )) {
        return;
      }
    } catch (_) {
      // 平台异常与无法唤起浏览器统一反馈，保留更新状态。
    }
    if (!mounted) return;
    ScaffoldMessenger.of(context)
        .showSnackBar(const SnackBar(content: Text('无法打开 GitHub，请稍后重试')));
  }

  Future<String> _loadVersion() async {
    try {
      return (await PackageInfo.fromPlatform()).version;
    } catch (_) {
      return '未知';
    }
  }
}
