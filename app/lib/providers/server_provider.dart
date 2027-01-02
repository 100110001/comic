import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../config.dart';
import '../services/api_client.dart';
import '../services/preference_writes.dart';
import '../utils/user_error.dart';
import 'update_provider.dart';

const _serverUrlKey = 'serverUrl';

class ServerSession {
  const ServerSession({required this.url, required this.generation});

  final String url;
  final int generation;
}

String normalizeServerUrl(String input) {
  final trimmed = input.trim();
  final uri = Uri.tryParse(trimmed);
  final validScheme = uri?.scheme == 'http' || uri?.scheme == 'https';
  final validPath = uri?.path.isEmpty == true || uri?.path == '/';
  if (uri == null ||
      !validScheme ||
      !uri.hasAuthority ||
      uri.host.isEmpty ||
      uri.userInfo.isNotEmpty ||
      !validPath ||
      uri.hasQuery ||
      uri.hasFragment) {
    throw const UserVisibleException(
      UserErrorKind.invalidAddress,
      '请输入完整的 http:// 或 https:// 服务器地址',
    );
  }

  return uri.replace(path: '').toString().replaceFirst(RegExp(r'/$'), '');
}

Future<String> loadServerUrl() async {
  final prefs = await SharedPreferences.getInstance();
  final stored = prefs.get(_serverUrlKey);
  try {
    if (stored is String) return normalizeServerUrl(stored);
    if (stored == null &&
        kDebugMode &&
        !kIsWeb &&
        defaultTargetPlatform == TargetPlatform.android) {
      final address = await rootBundle.loadString(
        'comic-debug-server.txt',
        cache: false,
      );
      return normalizeServerUrl(address);
    }
  } catch (_) {
    // 调试地址文件可选。缺少文件或地址无效时仍允许进入设置页。
  }
  return defaultServerUrl;
}

final serverSessionProvider =
    NotifierProvider<ServerSessionNotifier, ServerSession>(
      ServerSessionNotifier.new,
    );

class ServerSessionNotifier extends Notifier<ServerSession> {
  ServerSessionNotifier({this._initialUrl = defaultServerUrl});

  final String _initialUrl;

  @override
  ServerSession build() => ServerSession(url: _initialUrl, generation: 0);

  Future<void> _pending = Future<void>.value();

  Future<bool> save(String input) {
    final operation = _pending.then((_) => _save(normalizeServerUrl(input)));
    _pending = operation.then<void>(
      (_) {},
      onError: (Object error, StackTrace stack) {},
    );
    return operation;
  }

  Future<bool> _save(String normalized) async {
    if (!ref.mounted) return false;
    if (normalized == state.url) return false;

    final prefs = await SharedPreferences.getInstance();
    final saved = await writePreference(
      prefs,
      () => prefs.setString(_serverUrlKey, normalized),
    );
    if (!saved) {
      throw const UserVisibleException(
        UserErrorKind.persistence,
        '服务器地址保存失败，请重试',
      );
    }
    if (!ref.mounted) return false;
    state = ServerSession(url: normalized, generation: state.generation + 1);
    return true;
  }
}

typedef ApiClientFactory = ApiClient Function({
  required String baseUrl,
  required int generation,
});

final apiClientFactoryProvider = Provider<ApiClientFactory>(
  (ref) =>
      ({required baseUrl, required generation}) => ApiClient(
        baseUrl: baseUrl,
        generation: generation,
        verifyServer: true,
        // 仅当前正式会话可触发官方清单复查，设置页试连不影响全局。
        onClientOutdated: !kReleaseMode || generation < 0
            ? null
            : () {
                if (!ref.mounted ||
                    ref.read(serverSessionProvider).generation != generation) {
                  return;
                }
                unawaited(ref.read(appUpdateProvider.notifier).check());
              },
      ),
);

final apiClientProvider = Provider<ApiClient>((ref) {
  final session = ref.watch(serverSessionProvider);
  final client = ref.read(apiClientFactoryProvider)(
    baseUrl: session.url,
    generation: session.generation,
  );
  ref.onDispose(client.close);
  return client;
});

final serverConnectionTestProvider = FutureProvider.autoDispose
    .family<void, String>((ref, input) async {
      // 设置页通过一次性 read 触发测试；请求完成前必须阻止 autoDispose
      // 关闭底层 HTTP client。
      final keepAlive = ref.keepAlive();
      final url = normalizeServerUrl(input);
      final client = ref.read(apiClientFactoryProvider)(
        baseUrl: url,
        generation: -1,
      );
      ref.onDispose(client.close);
      try {
        await client.testConnection();
      } finally {
        keepAlive.close();
      }
    });
