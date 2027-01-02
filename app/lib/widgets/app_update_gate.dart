import '../theme.dart';
import 'press_feedback.dart';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/progress_lifecycle_provider.dart';
import '../providers/update_provider.dart';
import '../services/update_service.dart';

/// 位于 Navigator 外；强更时不挂载业务路由，返回不能露出原页面。
class AppUpdateGate extends ConsumerStatefulWidget {
  const AppUpdateGate({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<AppUpdateGate> createState() => _AppUpdateGateState();
}

class _AppUpdateGateState extends ConsumerState<AppUpdateGate> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && ref.read(appUpdateProvider).startupPending) {
        ref.read(appUpdateProvider.notifier).check();
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final update = ref.watch(appUpdateProvider);
    if (update.startupPending && !update.required) {
      return const Material(child: Center(child: CircularProgressIndicator()));
    }
    if (update.required) {
      return const AppUpdatePage();
    }
    final showOptional = update.available && !update.dismissed;
    return Stack(
      fit: StackFit.expand,
      children: [
        Offstage(
          offstage: showOptional,
          child: _UpdateApproved(child: widget.child),
        ),
        if (showOptional) const Positioned.fill(child: AppUpdatePage()),
      ],
    );
  }
}

class _UpdateApproved extends ConsumerWidget {
  const _UpdateApproved({required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(progressLifecycleProvider);
    return child;
  }
}

class AppUpdatePage extends ConsumerWidget {
  const AppUpdatePage({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(appUpdateProvider);
    final notifier = ref.read(appUpdateProvider.notifier);
    final info = state.info!;
    final busy = state.checking || state.installing;
    final reason = minimumReasonFor(info);
    return Material(
      color: Theme.of(context).scaffoldBackgroundColor,
      child: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 560),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Icon(Icons.system_update, size: 48),
                  const SizedBox(height: AppSpacing.lg),
                  Text(
                    state.required ? '需要更新后继续使用' : '发现新版本',
                    style: Theme.of(context).textTheme.headlineSmall,
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    '当前版本 v${state.currentVersion} · 最新版本 v${info.latestVersion}',
                  ),
                  if (state.required) ...[
                    const SizedBox(height: AppSpacing.xs),
                    Text('最低支持版本 v${minimumVersionFor(info)}'),
                    if (reason != null && reason.isNotEmpty) Text(reason),
                  ],
                  if (info.releaseNotes?.isNotEmpty == true) ...[
                    const SizedBox(height: AppSpacing.md),
                    Text(info.releaseNotes!),
                  ],
                  if (state.message != null) ...[
                    const SizedBox(height: AppSpacing.md),
                    Text(state.message!, semanticsLabel: state.message),
                  ],
                  if (busy) ...[
                    const SizedBox(height: AppSpacing.md),
                    Text(state.installing ? '正在下载并准备安装…' : '正在检查更新…'),
                    const SizedBox(height: AppSpacing.xs),
                    const LinearProgressIndicator(),
                  ],
                  const SizedBox(height: AppSpacing.lg),
                  Wrap(
                    spacing: 12,
                    runSpacing: 12,
                    children: [
                      FilledButton.icon(
                        onPressed: busy ? null : notifier.install,
                        icon: const Icon(Icons.download),
                        label: const Text('下载并更新'),
                      ).withFeedback(),
                      OutlinedButton(
                        onPressed: busy ? null : notifier.check,
                        child: const Text('重新检查'),
                      ).withFeedback(),
                      if (!state.required)
                        TextButton(
                          onPressed: busy ? null : notifier.dismiss,
                          child: const Text('稍后更新'),
                        ).withFeedback(),
                      TextButton(
                        onPressed: exitForUpdate,
                        child: const Text('退出应用'),
                      ).withFeedback(),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
