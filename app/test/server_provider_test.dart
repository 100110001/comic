import 'package:comic/providers/settings_provider.dart';

import 'dart:async';
import 'dart:convert';

import 'package:comic/providers/server_provider.dart';
import 'package:comic/providers/server_data.dart';
import 'package:comic/services/api_client.dart';
import 'package:comic/utils/user_error.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:comic/config.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';

class _DelayedApiClient extends ApiClient {
  _DelayedApiClient(this.completer)
    : super(baseUrl: 'http://example.test', generation: -1);

  final Completer<void> completer;
  bool closed = false;

  @override
  Future<void> testConnection() => completer.future;

  @override
  void close() => closed = true;
}

class _FailingPreferencesStore extends InMemorySharedPreferencesStore {
  _FailingPreferencesStore() : super.empty();
  bool fail = true;
  Completer<void>? block;
  @override
  Future<bool> setValue(String valueType, String key, Object value) async {
    await block?.future;
    if (fail) return false;
    return super.setValue(valueType, key, value);
  }
}

class _ReloadingPreferencesStore extends InMemorySharedPreferencesStore {
  _ReloadingPreferencesStore() : super.empty();
  final reloadStarted = Completer<void>();
  final releaseReload = Completer<void>();
  final writes = <String>[];
  bool holdReload = false;

  @override
  Future<Map<String, Object>> getAll() async {
    final snapshot = await super.getAll();
    if (holdReload) {
      if (!reloadStarted.isCompleted) reloadStarted.complete();
      await releaseReload.future;
    }
    return snapshot;
  }

  @override
  Future<bool> setValue(String valueType, String key, Object value) async {
    writes.add(key);
    if (key == 'flutter.themeMode') return false;
    return super.setValue(valueType, key, value);
  }
}

void main() {
  testWidgets('Android 调试版仅在没有保存地址时使用本机调试配置', (tester) async {
    final messenger = tester.binding.defaultBinaryMessenger;
    String? address = '  http://dev.example.test:8888/\n';
    var reads = 0;
    messenger.setMockMessageHandler('flutter/assets', (message) async {
      expect(
        utf8.decode(message!.buffer.asUint8List()),
        'comic-debug-server.txt',
      );
      reads++;
      return address == null
          ? null
          : ByteData.sublistView(utf8.encode(address));
    });
    addTearDown(() {
      messenger.setMockMessageHandler('flutter/assets', null);
      debugDefaultTargetPlatformOverride = null;
    });

    SharedPreferences.setMockInitialValues({});
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;
    expect(await loadServerUrl(), defaultServerUrl);
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    SharedPreferences.setMockInitialValues({'serverUrl': 'https://saved.test'});
    expect(await loadServerUrl(), 'https://saved.test');
    expect(reads, 0);
    SharedPreferences.setMockInitialValues({});
    expect(await loadServerUrl(), 'http://dev.example.test:8888');
    expect(
      (await SharedPreferences.getInstance()).containsKey('serverUrl'),
      isFalse,
    );
    address = 'http://dev.example.test/invalid';
    expect(await loadServerUrl(), defaultServerUrl);
    address = null;
    expect(await loadServerUrl(), defaultServerUrl);
    expect(reads, 3);
    debugDefaultTargetPlatformOverride = null;
  });

  test('未配置服务器时仅访问本机，已保存的有效地址优先', () async {
    SharedPreferences.setMockInitialValues({});
    expect(await loadServerUrl(), 'http://127.0.0.1:8888');
    SharedPreferences.setMockInitialValues({'serverUrl': 'https://comic.test'});
    expect(await loadServerUrl(), 'https://comic.test');
  });
  test('一种偏好失败恢复期间另一种偏好等待，成功值不被旧快照覆盖', () async {
    SharedPreferences.setMockInitialValues({});
    final previous = SharedPreferencesStorePlatform.instance;
    final store = _ReloadingPreferencesStore();
    SharedPreferencesStorePlatform.instance = store;
    addTearDown(() {
      SharedPreferencesStorePlatform.instance = previous;
      SharedPreferences.resetStatic();
    });
    await SharedPreferences.getInstance();
    store.holdReload = true;
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final theme = container.read(themeModeProvider.notifier);
    final tray = container.read(closeToTrayProvider.notifier);
    final failure = expectLater(
      theme.setMode(ThemeMode.dark),
      throwsA(isA<UserVisibleException>()),
    );
    await store.reloadStarted.future;
    final success = tray.setEnabled(false);
    await Future<void>.delayed(Duration.zero);
    expect(store.writes, ['flutter.themeMode']);
    store.releaseReload.complete();
    await Future.wait([failure, success]);
    expect(container.read(themeModeProvider), ThemeMode.system);
    expect(container.read(closeToTrayProvider), isFalse);
    expect(await loadCloseToTray(), isFalse);
  });

  test('主题、托盘和服务器写入失败保留旧值与缓存，失败后仍能重试', () async {
    SharedPreferences.setMockInitialValues({});
    final previous = SharedPreferencesStorePlatform.instance;
    final store = _FailingPreferencesStore();
    SharedPreferencesStorePlatform.instance = store;
    addTearDown(() {
      SharedPreferencesStorePlatform.instance = previous;
      SharedPreferences.resetStatic();
    });
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final theme = container.read(themeModeProvider.notifier);
    final tray = container.read(closeToTrayProvider.notifier);
    final server = container.read(serverSessionProvider.notifier);
    await expectLater(
      server.save('http://new.example.test'),
      throwsA(isA<UserVisibleException>()),
    );
    expect(container.read(serverSessionProvider).url, defaultServerUrl);
    expect(await loadServerUrl(), defaultServerUrl);
    await expectLater(
      theme.setMode(ThemeMode.dark),
      throwsA(isA<UserVisibleException>()),
    );
    await expectLater(
      tray.setEnabled(false),
      throwsA(isA<UserVisibleException>()),
    );
    expect(container.read(themeModeProvider), ThemeMode.system);
    expect(container.read(closeToTrayProvider), isTrue);
    expect(await loadThemeMode(), ThemeMode.system);
    expect(await loadCloseToTray(), isTrue);
    store.fail = false;
    await server.save('http://new.example.test');
    expect(
      container.read(serverSessionProvider).url,
      'http://new.example.test',
    );
    expect(await loadServerUrl(), 'http://new.example.test');
    await theme.setMode(ThemeMode.dark);
    await tray.setEnabled(false);
    expect(container.read(themeModeProvider), ThemeMode.dark);
    expect(container.read(closeToTrayProvider), isFalse);
    expect(await loadThemeMode(), ThemeMode.dark);
    expect(await loadCloseToTray(), isFalse);
  });

  testWidgets('服务器保存期间离开页面仍完成切源和状态清理', (tester) async {
    SharedPreferences.setMockInitialValues({});
    final previous = SharedPreferencesStorePlatform.instance;
    final block = Completer<void>();
    final store = _FailingPreferencesStore()
      ..fail = false
      ..block = block;
    SharedPreferencesStorePlatform.instance = store;
    addTearDown(() {
      SharedPreferencesStorePlatform.instance = previous;
      SharedPreferences.resetStatic();
    });
    final container = ProviderContainer();
    addTearDown(container.dispose);
    Future<bool>? pending;
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          home: Consumer(
            builder: (context, ref, child) => TextButton(
              onPressed: () {
                pending = saveServerUrl(ref, 'http://new.example.test');
              },
              child: const Text('保存'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('保存'));
    await tester.pump();
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const SizedBox()),
    );
    block.complete();
    await tester.pump();
    expect(await pending, isTrue);
    expect(
      container.read(serverSessionProvider).url,
      'http://new.example.test',
    );
    expect(tester.takeException(), isNull);
  });

  test('损坏的启动偏好、无效服务器地址及非有限窗口尺寸安全回退', () async {
    SharedPreferences.setMockInitialValues({
      'serverUrl': true,
      'themeMode': 1,
      kCloseToTrayKey: 'false',
      kWindowBoundsKey: true,
    });
    expect(await loadServerUrl(), defaultServerUrl);
    expect(await loadThemeMode(), ThemeMode.system);
    expect(await loadCloseToTray(), isTrue);
    expect(await loadWindowBounds(), isNull);
    SharedPreferences.setMockInitialValues({'serverUrl': 'not-a-url'});
    expect(await loadServerUrl(), defaultServerUrl);
    for (final bounds in ['NaN,0,800,600', '0,0,Infinity,600']) {
      SharedPreferences.setMockInitialValues({kWindowBoundsKey: bounds});
      expect(await loadWindowBounds(), isNull);
    }
  });

  test('快速修改外观和托盘偏好按顺序保存并发布', () async {
    SharedPreferences.setMockInitialValues({});
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final theme = container.read(themeModeProvider.notifier);
    final tray = container.read(closeToTrayProvider.notifier);
    await Future.wait([
      theme.setMode(ThemeMode.dark),
      theme.setMode(ThemeMode.light),
      tray.setEnabled(false),
      tray.setEnabled(true),
    ]);
    expect(container.read(themeModeProvider), ThemeMode.light);
    expect(await loadThemeMode(), ThemeMode.light);
    expect(container.read(closeToTrayProvider), isTrue);
    expect(await loadCloseToTray(), isTrue);
  });

  test('两入口的阅读偏好串行合并，重启恢复且损坏项独立回退', () async {
    SharedPreferences.setMockInitialValues({});
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final notifier = container.read(readerPreferencesProvider.notifier);
    await Future.wait([
      notifier.update((p) => p.copyWith(mode: ReaderMode.doublePage)),
      notifier.update((p) => p.copyWith(background: ReaderBackground.paper)),
      notifier.update((p) => p.copyWith(autoHide: false)),
    ]);
    final loaded = await loadReaderPreferences();
    expect(loaded.mode, ReaderMode.doublePage);
    expect(loaded.background, ReaderBackground.paper);
    expect(loaded.autoHide, isFalse);
    final restored = ProviderContainer(
      overrides: [
        readerPreferencesProvider.overrideWith(
          () => ReaderPreferencesNotifier(initial: loaded),
        ),
      ],
    );
    addTearDown(restored.dispose);
    expect(restored.read(readerPreferencesProvider).toJson(), loaded.toJson());
    SharedPreferences.setMockInitialValues({
      kReaderPreferencesKey:
          '{"mode":"invalid","background":"gray","autoHide":"invalid"}',
    });
    final partial = await loadReaderPreferences();
    expect(partial.mode, ReaderMode.automatic);
    expect(partial.background, ReaderBackground.gray);
    expect(partial.autoHide, isTrue);
    SharedPreferences.setMockInitialValues({
      kReaderPreferencesKey: 'invalid json',
    });
    expect(
      (await loadReaderPreferences()).toJson(),
      const ReaderPreferences().toJson(),
    );
  });

  group('normalizeServerUrl', () {
    test('规范化空白和尾斜杠', () {
      expect(
        normalizeServerUrl('  http://192.168.1.8:8888/  '),
        'http://192.168.1.8:8888',
      );
      expect(normalizeServerUrl('https://[::1]:8888/'), 'https://[::1]:8888');
    });

    test('拒绝不是服务器 origin 的地址', () {
      for (final value in [
        '',
        '192.168.1.8:8888',
        'ftp://example.com',
        'http://user@example.com',
        'http://example.com/comic',
        'http://example.com?x=1',
        'http://example.com/#fragment',
      ]) {
        expect(
          () => normalizeServerUrl(value),
          throwsA(isA<UserVisibleException>()),
          reason: value,
        );
      }
    });
  });

  test('一次性读取连接测试时 HTTP 客户端存活到请求完成', () async {
    final completer = Completer<void>();
    late _DelayedApiClient client;
    final container = ProviderContainer(
      overrides: [
        apiClientFactoryProvider.overrideWithValue(({
          required baseUrl,
          required generation,
        }) {
          return client = _DelayedApiClient(completer);
        }),
      ],
    );
    addTearDown(container.dispose);

    final result = container.read(
      serverConnectionTestProvider('http://example.test').future,
    );
    await container.pump();
    await Future<void>.delayed(Duration.zero);
    await container.pump();
    expect(client.closed, isFalse);

    completer.complete();
    await expectLater(result, completes);
    await container.pump();
    await Future<void>.delayed(Duration.zero);
    await container.pump();
    expect(client.closed, isTrue);
  });
}
