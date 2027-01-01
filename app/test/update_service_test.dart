import 'dart:async';

import 'package:comic/services/update_service.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:flutter/foundation.dart';
import 'package:comic/models/update_info.dart';

import 'dart:convert';

import 'package:comic/providers/update_provider.dart';
import 'package:comic/providers/progress_lifecycle_provider.dart';
import 'package:comic/widgets/app_update_gate.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _StartupNotifier extends AppUpdateNotifier {
  _StartupNotifier({required super.fetch, required super.version});

  @override
  AppUpdateState build() => const AppUpdateState(startupPending: true);
}

void main() {
  const mandatory = UpdateInfo(
    latestVersion: '1.3.0',
    windowsUrl: 'https://example.test/update.exe',
    androidUrl: 'https://example.test/update.apk',
    windowsMinimumVersion: '1.2.2',
    androidMinimumVersion: '1.2.3',
  );

  test('GitHub 二进制附件未声明字符集时按 UTF-8 读取更新说明和最低版本原因', () async {
    const notes = '补页后可按原图续读。\nWindows 和 Android 📚';
    const reason = '修复旧版缺陷';
    final manifest = mandatory.toJson()..['releaseNotes'] = notes;
    (manifest['platforms'] as Map)['windows']['minimumSupportReason'] = reason;
    final info = await http.runWithClient(
      fetchUpdateInfo,
      () => MockClient(
        (_) async => http.Response.bytes(
          utf8.encode(jsonEncode(manifest)),
          200,
          headers: {'content-type': 'application/octet-stream'},
        ),
      ),
    );
    expect(info?.releaseNotes, notes);
    expect(info?.windowsMinimumReason, reason);
  });

  test('同主版本按平台最低版本强更，边界版本放行', () {
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;
    expect(requiresUpdate(mandatory, '1.2.1'), isTrue);
    expect(requiresUpdate(mandatory, '1.2.2'), isFalse);
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    expect(requiresUpdate(mandatory, '1.2.2'), isTrue);
    debugDefaultTargetPlatformOverride = TargetPlatform.linux;
    expect(requiresUpdate(mandatory, '1.0.0'), isFalse);
  });

  test('跨主版本仍比较各平台最低版本，按数字段判断并允许等于门槛', () {
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    const info = UpdateInfo(
      latestVersion: '2.0.0',
      windowsUrl: 'https://example.test/update.exe',
      androidUrl: 'https://example.test/update.apk',
      windowsMinimumVersion: '2.0.0',
      androidMinimumVersion: '1.2.10',
    );
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;
    expect(requiresUpdate(info, '1.2.2'), isTrue);
    expect(requiresUpdate(info, '2.0.0'), isFalse);
    expect(requiresUpdate(info, '2.0.1'), isFalse);
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    expect(requiresUpdate(info, '1.2.9'), isTrue);
    expect(requiresUpdate(info, '1.2.10'), isFalse);
    expect(requiresUpdate(info, '1.3.0'), isFalse);
  });

  test('拒绝异常清单，兼容没有最低版本的旧清单', () {
    for (final version in ['1.3.0-beta', '1.3.0+1', '1.3', '01.3.0']) {
      final manifest = mandatory.toJson()..['latestVersion'] = version;
      expect(
        () => UpdateInfo.fromJson(manifest),
        throwsFormatException,
        reason: version,
      );
    }
    final json = mandatory.toJson();
    (json['platforms'] as Map)['windows']['minimumSupportedVersion'] = '2.0.0';
    expect(() => UpdateInfo.fromJson(json), throwsFormatException);
    final badUrl = mandatory.toJson();
    (badUrl['platforms'] as Map)['android']['downloadUrl'] = 'file:///bad.apk';
    expect(() => UpdateInfo.fromJson(badUrl), throwsFormatException);
    final old = UpdateInfo.fromJson({
      'latestVersion': '2.0.0',
      'platforms': {
        'windows': {'downloadUrl': 'https://example.test/update.exe'},
      },
    });
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    expect(requiresUpdate(old, '1.0.0'), isFalse);
  });

  test('缓存强更经断网重启仍有效，新的有效清单可以撤回门槛', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    SharedPreferences.setMockInitialValues({});
    var online = true;
    var result = mandatory;
    AppUpdateNotifier notifier() => AppUpdateNotifier(
      fetch: () async {
        if (!online) throw Exception('离线');
        return result;
      },
      version: () async => '1.2.1',
    );
    final first = ProviderContainer(
      overrides: [appUpdateProvider.overrideWith(notifier)],
    );
    await first.read(appUpdateProvider.notifier).check();
    expect(first.read(appUpdateProvider).required, isTrue);
    first.dispose();
    online = false;
    final restarted = ProviderContainer(
      overrides: [appUpdateProvider.overrideWith(notifier)],
    );
    addTearDown(restarted.dispose);
    await restarted.read(appUpdateProvider.notifier).check();
    expect(restarted.read(appUpdateProvider).required, isTrue);
    restarted.read(appUpdateProvider.notifier).dismiss();
    expect(restarted.read(appUpdateProvider).dismissed, isFalse);
    online = true;
    result = UpdateInfo.fromJson({
      ...mandatory.toJson(),
      'platforms': {
        'android': {
          'downloadUrl': mandatory.androidUrl,
          'minimumSupportedVersion': '1.0.0',
        },
      },
    });
    await restarted.read(appUpdateProvider.notifier).check();
    expect(restarted.read(appUpdateProvider).required, isFalse);
    final prefs = await SharedPreferences.getInstance();
    expect(
      jsonDecode(
        prefs.getString(updateCacheKey)!,
      )['platforms']['android']['minimumSupportedVersion'],
      '1.0.0',
    );
  });

  test('离线恢复旧版乱码说明时保留强更与正常外文，不回写旧缓存', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    const notes = '更新说明 📚\nWindows 和 Android';
    final json = mandatory.toJson()
      ..['releaseNotes'] = latin1.decode(utf8.encode(notes));
    final platforms = json['platforms'] as Map;
    platforms['windows']['minimumSupportReason'] = latin1.decode(
      utf8.encode('大'),
    );
    platforms['android']['minimumSupportReason'] = 'Café déjà vu';
    final raw = jsonEncode(json);
    SharedPreferences.setMockInitialValues({updateCacheKey: raw});
    final container = ProviderContainer(
      overrides: [
        appUpdateProvider.overrideWith(
          () => AppUpdateNotifier(
            fetch: () async => throw Exception('离线'),
            version: () async => '1.2.1',
          ),
        ),
      ],
    );
    addTearDown(container.dispose);
    await container.read(appUpdateProvider.notifier).check();
    final state = container.read(appUpdateProvider);
    expect(state.required, isTrue);
    expect(state.info?.releaseNotes, notes);
    expect(state.info?.windowsMinimumReason, '大');
    expect(state.info?.androidMinimumReason, 'Café déjà vu');
    expect(state.info?.windowsUrl, mandatory.windowsUrl);
    expect(
      (await SharedPreferences.getInstance()).getString(updateCacheKey),
      raw,
    );
  });

  test('首次断网或缓存损坏不阻断进入', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    SharedPreferences.setMockInitialValues({updateCacheKey: '{bad'});
    final container = ProviderContainer(
      overrides: [
        appUpdateProvider.overrideWith(
          () => AppUpdateNotifier(
            fetch: () async => throw Exception('离线'),
            version: () async => '1.2.1',
          ),
        ),
      ],
    );
    addTearDown(container.dispose);
    await container.read(appUpdateProvider.notifier).check();
    expect(container.read(appUpdateProvider).required, isFalse);
    expect(container.read(appUpdateProvider).startupPending, isFalse);
  });

  for (final cached in [false, true]) {
    testWidgets('启动等待清单 3 秒后沿用缓存，忽略迟到响应（缓存强更 $cached）', (tester) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      SharedPreferences.setMockInitialValues({
        if (cached) updateCacheKey: jsonEncode(mandatory.toJson()),
      });
      final startup = Completer<UpdateInfo>();
      final manual = Completer<UpdateInfo>();
      var calls = 0;
      final container = ProviderContainer(
        overrides: [
          appUpdateProvider.overrideWith(
            () => _StartupNotifier(
              version: () async => '1.2.1',
              fetch: () => calls++ == 0 ? startup.future : manual.future,
            ),
          ),
        ],
      );
      addTearDown(container.dispose);
      final notifier = container.read(appUpdateProvider.notifier);
      AppUpdateState read() => container.read(appUpdateProvider);
      final checking = notifier.check();
      await tester.pump();
      await tester.pump(const Duration(milliseconds: 2999));
      expect(read().startupPending, isTrue);
      await tester.pump(const Duration(milliseconds: 1));
      expect(read().startupPending, isFalse);
      await checking;
      expect(read().checking, isFalse);
      expect(read().required, cached);

      final retry = notifier.check();
      await tester.pump();
      startup.complete(
        cached
            ? const UpdateInfo(
                latestVersion: '1.2.1',
                androidUrl: 'https://example.test/update.apk',
              )
            : mandatory,
      );
      await tester.pump(const Duration(seconds: 4));
      expect(read().checking, isTrue);
      expect(read().required, cached);
      manual.complete(mandatory);
      await retry;
      expect(read().required, isTrue);
      debugDefaultTargetPlatformOverride = null;
    });
  }

  for (final (current, requiredUpdate, optional) in [
    ('1.2.2', true, false),
    ('1.2.3', false, true),
    ('1.3.0', false, false),
  ]) {
    testWidgets('Android 启动自动检查版本 $current 并按最低版本决定能否跳过', (tester) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      SharedPreferences.setMockInitialValues({});
      var checks = 0;
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            progressLifecycleProvider.overrideWith((ref) {}),
            appUpdateProvider.overrideWith(
              () => _StartupNotifier(
                version: () async => current,
                fetch: () async {
                  checks++;
                  return mandatory;
                },
              ),
            ),
          ],
          child: MaterialApp(
            builder: (context, child) => AppUpdateGate(child: child!),
            home: const Text('业务首页'),
          ),
        ),
      );
      expect(find.text('业务首页'), findsNothing);
      await tester.pumpAndSettle();
      expect(checks, 1);
      expect(
        find.text('需要更新后继续使用'),
        requiredUpdate ? findsOneWidget : findsNothing,
      );
      expect(find.text('稍后更新'), optional ? findsOneWidget : findsNothing);
      if (optional) {
        await tester.tap(find.text('稍后更新'));
        await tester.pumpAndSettle();
        expect(find.byType(AppUpdatePage), findsNothing);
      }
      expect(find.text('业务首页'), requiredUpdate ? findsNothing : findsOneWidget);
      debugDefaultTargetPlatformOverride = null;
    });
  }

  testWidgets('根更新门移除已有详情路由，返回与重试失败不能解除强更', (tester) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    SharedPreferences.setMockInitialValues({});
    var lifecycleDisposed = false;
    final container = ProviderContainer(
      overrides: [
        progressLifecycleProvider.overrideWith((ref) {
          ref.onDispose(() => lifecycleDisposed = true);
        }),
        appUpdateProvider.overrideWith(
          () => AppUpdateNotifier(
            fetch: () async => mandatory,
            version: () async => '1.2.1',
          ),
        ),
      ],
    );
    addTearDown(container.dispose);
    // 使用独立子导航作为已存在的业务树；强更后整个树必须卸载。
    final nav = GlobalKey<NavigatorState>();
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          builder: (context, child) => AppUpdateGate(child: child!),
          navigatorKey: nav,
          home: const Text('业务首页'),
        ),
      ),
    );
    nav.currentState!.push(
      MaterialPageRoute<void>(builder: (_) => const Text('详情页')),
    );
    await tester.pumpAndSettle();
    expect(find.text('详情页'), findsOneWidget);
    await container.read(appUpdateProvider.notifier).check();
    await tester.pumpAndSettle();
    expect(find.text('需要更新后继续使用'), findsOneWidget);
    expect(find.text('详情页'), findsNothing);
    expect(nav.currentState, isNull);
    expect(lifecycleDisposed, isTrue);
    expect(find.text('稍后更新'), findsNothing);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.text('需要更新后继续使用'), findsOneWidget);
    // 平台安装器不可用时失败，仍保留最低版本要求。
    await tester.tap(find.text('下载并更新'));
    await tester.pumpAndSettle();
    expect(container.read(appUpdateProvider).required, isTrue);
    expect(find.text('下载安装失败，请重试'), findsOneWidget);
    debugDefaultTargetPlatformOverride = null;
  });

  test('更新包严格匹配支持的平台', () {
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    const info = UpdateInfo(
      latestVersion: '1.0.1',
      windowsUrl: 'windows.exe',
      androidUrl: 'android.apk',
    );
    for (final platform in TargetPlatform.values) {
      debugDefaultTargetPlatformOverride = platform;
      expect(updateUrlFor(info), switch (platform) {
        TargetPlatform.windows => 'windows.exe',
        TargetPlatform.android => 'android.apk',
        _ => null,
      });
    }
  });
}
