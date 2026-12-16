import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../config.dart';
import '../system_version.dart';
import '../models/update_info.dart';
import '../models/chapter.dart';
import '../models/comic.dart';
import '../models/favorite_author.dart';
import '../models/image_item.dart';
import '../models/super_resolution_job.dart';
import '../models/image_resolution.dart';
import '../models/reading_progress_entry.dart';
import '../utils/user_error.dart';

void checkServerVersion(
  Map<dynamic, dynamic> data,
  String current,
  String minimum,
) {
  final legacy =
      !data.containsKey('version') &&
      !data.containsKey('minimumSupportedVersion');
  final server = legacy ? '0.0.0' : data['version'];
  final required = legacy ? '0.0.0' : data['minimumSupportedVersion'];
  try {
    if (server is! String ||
        required is! String ||
        compareVersions(required, server) > 0) {
      throw const FormatException();
    }
    if (compareVersions(current, required) < 0) {
      throw UserVisibleException(
        UserErrorKind.rejected,
        '请升级客户端至 v$required 或更高版本',
      );
    }
    if (compareVersions(server, minimum) < 0) {
      throw UserVisibleException(
        UserErrorKind.rejected,
        '请升级后端至 v$minimum 或更高版本',
      );
    }
  } on FormatException {
    throw const UserVisibleException(
      UserErrorKind.invalidResponse,
      '服务器版本信息无效',
    );
  }
}

/// 绑定到一个不可变服务器会话的漫画 API 客户端。
class ApiClient {
  ApiClient({
    required this.baseUrl,
    required this.generation,
    http.Client? client,
    this.timeout = requestTimeout,
    this.verifyServer = false,
  }) : _client = client ?? http.Client(),
       _ownsClient = client == null;

  final bool verifyServer;
  bool _compatible = false;
  final String baseUrl;
  final int generation;
  final Duration timeout;
  final http.Client _client;
  final bool _ownsClient;
  final _pendingReads = <String, Future<Map<String, dynamic>>>{};
  Set<int> _deletedComicIds = {};

  bool isComicDeleted(int id) => _deletedComicIds.contains(id);

  void close() {
    if (_ownsClient) _client.close();
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String path, {
    Object? body,
  }) {
    if (method != 'GET') {
      // 变更前及变更完成后的读取不能共享旧结果。
      _pendingReads.clear();
      return _sendRequest(
        method,
        path,
        body: body,
      ).whenComplete(_pendingReads.clear);
    }
    final existing = _pendingReads[path];
    if (existing != null) return existing;
    late final Future<Map<String, dynamic>> pending;
    pending = _sendRequest(method, path).whenComplete(() {
      // 清表后可能已有新的同路径请求，旧请求只清理自己。
      if (identical(_pendingReads[path], pending)) _pendingReads.remove(path);
    });
    _pendingReads[path] = pending;
    return pending;
  }

  Future<Map<String, dynamic>> _sendRequest(
    String method,
    String path, {
    Object? body,
  }) async {
    if (verifyServer && !_compatible && path != '/api/health') {
      await testConnection();
    }
    final uri = Uri.parse('$baseUrl$path');
    debugPrint('[API] $method $uri');

    final headers = {
      'X-Comic-Version': systemVersion,
      'X-Comic-Minimum-Version': minimumSupportedVersion,
      if (body != null) 'Content-Type': 'application/json',
    };
    final encodedBody = body == null ? null : jsonEncode(body);

    try {
      late final Future<http.Response> pending;
      switch (method) {
        case 'GET':
          pending = _client.get(uri, headers: headers);
          break;
        case 'POST':
          pending = _client.post(uri, headers: headers, body: encodedBody);
          break;
        case 'PUT':
          pending = _client.put(uri, headers: headers, body: encodedBody);
          break;
        case 'DELETE':
          pending = _client.delete(uri, headers: headers, body: encodedBody);
          break;
        default:
          throw StateError('Unsupported HTTP method: $method');
      }

      final response = await pending.timeout(timeout);
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw _httpError(response);
      }
      return _decodeEnvelope(response.body);
    } on UserVisibleException {
      rethrow;
    } on TimeoutException catch (error) {
      throw UserVisibleException(
        UserErrorKind.timeout,
        '请求超时，请检查服务器地址和网络',
        cause: error,
      );
    } on http.ClientException catch (error) {
      final detail = error.message.toLowerCase();
      if (detail.contains('certificate') || detail.contains('handshake')) {
        throw UserVisibleException(
          UserErrorKind.secureConnection,
          '无法建立安全连接，请检查服务器证书',
          cause: error,
        );
      }
      throw UserVisibleException(
        UserErrorKind.connection,
        '无法连接服务器，请检查地址和网络',
        cause: error,
      );
    } on FormatException catch (error) {
      throw UserVisibleException(
        UserErrorKind.invalidResponse,
        '服务器响应异常，请确认地址是否正确',
        cause: error,
      );
    }
  }

  UserVisibleException _httpError(http.Response response) {
    final message = _responseMessage(response.body);
    if (response.statusCode >= 500) {
      return UserVisibleException(
        UserErrorKind.server,
        message ?? '服务器内部错误（HTTP ${response.statusCode}）',
      );
    }
    return UserVisibleException(
      UserErrorKind.rejected,
      message ?? '服务器拒绝请求（HTTP ${response.statusCode}）',
    );
  }

  String? _responseMessage(String body) {
    try {
      final decoded = jsonDecode(body);
      if (decoded is Map && decoded['message'] is String) {
        final message = (decoded['message'] as String).trim();
        return message.isEmpty ? null : message;
      }
    } catch (_) {}
    return null;
  }

  Map<String, dynamic> _decodeEnvelope(String body) {
    final decoded = jsonDecode(body);
    if (decoded is! Map<String, dynamic> || decoded['code'] is! num) {
      throw const UserVisibleException(
        UserErrorKind.invalidResponse,
        '服务器响应异常，请确认地址是否正确',
      );
    }
    if ((decoded['code'] as num) != 0) {
      final message = decoded['message'];
      throw UserVisibleException(
        UserErrorKind.rejected,
        message is String && message.trim().isNotEmpty ? message : '服务器拒绝请求',
      );
    }
    return decoded;
  }

  T _parse<T>(T Function() parser) {
    try {
      return parser();
    } on UserVisibleException {
      rethrow;
    } catch (error) {
      throw UserVisibleException(
        UserErrorKind.invalidResponse,
        '服务器响应异常，请确认地址是否正确',
        cause: error,
      );
    }
  }

  Future<void> testConnection() async {
    _compatible = false;
    final envelope = await _request('GET', '/api/health');
    final data = envelope['data'];
    if (data is! Map || data['status'] != 'ok') {
      throw const UserVisibleException(
        UserErrorKind.invalidResponse,
        '该地址不是可识别的漫画服务器',
      );
    }
    checkServerVersion(data, systemVersion, minimumSupportedVersion);
    _compatible = true;
  }

  Future<({List<Comic> list, int total})> getComics({
    int pageOffset = 1,
    int pageSize = 20,
    String keyword = '',
    bool random = false,
    int? seed,
    bool recent = false,
  }) async {
    final query = <String, String>{
      'pageOffset': '$pageOffset',
      'pageSize': '$pageSize',
      if (keyword.isNotEmpty) 'keyword': keyword,
      if (random) 'random': '1',
      if (seed != null) 'seed': '$seed',
      if (recent) 'sort': 'recent',
    };
    final path = Uri(path: '/api/comics', queryParameters: query).toString();
    final data = await _request('GET', path);
    return _parse(() {
      final list = (data['data'] as List)
          .map((item) => Comic.fromJson(item, serverUrl: baseUrl))
          .toList();
      return (list: list, total: data['total'] as int);
    });
  }

  Future<({List<Comic> list, int total})> getRandomPage({
    required int seed,
    required int pageOffset,
    required int pageSize,
  }) {
    return getComics(
      random: true,
      seed: seed,
      pageOffset: pageOffset,
      pageSize: pageSize,
    );
  }

  Future<
    ({
      Comic comic,
      List<Chapter> chapters,
      bool favorited,
      bool authorFavorited,
      ({int chapterId, int pageNumber})? progress,
    })
  >
  getComic(int id) async {
    final envelope = await _request('GET', '/api/comics/$id');
    return _parse(() {
      final data = envelope['data'];
      final comic = Comic.fromJson(data, serverUrl: baseUrl);
      final chapters = (data['chapters'] as List)
          .map((item) => Chapter.fromJson(item))
          .toList();
      final progress = data['progress'];
      return (
        comic: comic,
        chapters: chapters,
        favorited: data['favorited'] == true,
        authorFavorited: data['authorFavorited'] == true,
        progress:
            progress != null &&
                progress['chapterId'] != null &&
                progress['pageNumber'] != null
            ? (
                chapterId: progress['chapterId'] as int,
                pageNumber: progress['pageNumber'] as int,
              )
            : null,
      );
    });
  }

  Future<void> openComicDirectory(int id) async {
    final envelope = await _request('POST', '/api/comics/$id/open-directory');
    _parse(() {
      final data = envelope['data'];
      if (data is! Map || data['comicId'] != id) {
        throw const FormatException('Invalid directory response');
      }
    });
  }

  Future<List<ImageItem>> getChapterImages(
    int chapterId, {
    List<int>? dimensions,
  }) async {
    final suffix = dimensions == null
        ? ''
        : '?dimensions=${dimensions.join(',')}';
    final data = await _request(
      'GET',
      '/api/chapters/$chapterId/images$suffix',
    );
    return _parse(
      () => (data['data'] as List)
          .map((item) => ImageItem.fromJson(item, serverUrl: baseUrl))
          .toList(),
    );
  }

  Future<List<ImageResolution>> resolveImages(
    List<ImageItem> images, {
    required bool upscale,
    Map<int, int>? priorities,
  }) async {
    final data = await _request(
      'POST',
      '/api/images/resolve',
      body: {
        'upscale': upscale,
        'images': images
            .map(
              (image) => {
                'id': image.id,
                if (priorities?.containsKey(image.id) == true)
                  'priority': priorities![image.id],
                'version': Uri.parse(image.url).queryParameters['v'],
              },
            )
            .toList(),
      },
    );
    return _parse(
      () => (data['data'] as List)
          .map(
            (item) =>
                ImageResolution.fromJson(item as Map<String, dynamic>, baseUrl),
          )
          .toList(),
    );
  }

  Future<List<SuperResolutionJob>> getSuperResolutionJobs(
    List<String> keys,
  ) async {
    final path = Uri(
      path: '/api/super-resolution/jobs',
      queryParameters: {'keys': keys.join(',')},
    ).toString();
    final data = await _request('GET', path);
    return _parse(
      () => (data['data'] as List)
          .map(
            (item) => SuperResolutionJob.fromJson(
              item as Map<String, dynamic>,
              baseUrl,
            ),
          )
          .toList(),
    );
  }

  Future<int> getSuperResolutionLookahead() async {
    final data = await _request('GET', '/api/super-resolution/policy');
    return _parse(() {
      final value = data['data']['lookahead'];
      if (value is! int || value < 2 || value > 10) {
        throw const FormatException('无效超分预处理策略');
      }
      return value;
    });
  }

  Future<void> clearSuperResolutionCache() async {
    await _request('DELETE', '/api/super-resolution/cache');
  }

  Future<List<ReadingProgressEntry>> getRecent() async {
    final data = await _request('GET', '/api/mine/recent');
    final entries = _parse(
      () => (data['data'] as List)
          .map(
            (item) => ReadingProgressEntry.fromJson(item, serverUrl: baseUrl),
          )
          .toList(),
    );
    _deletedComicIds = _parse(
      () => (data['deletedComicIds'] as List? ?? [])
          .map((id) => (id as num).toInt())
          .toSet(),
    );
    return entries;
  }

  Future<List<Comic>> getFavorites() async {
    final data = await _request('GET', '/api/mine/favorites');
    return _parse(
      () => (data['data'] as List)
          .map((item) => Comic.fromJson(item, serverUrl: baseUrl))
          .toList(),
    );
  }

  Future<int> getProgressRevision(int comicId) async {
    // 写入前提单独读取，不复用其他读取任务的在途结果。
    final envelope = await _sendRequest('GET', '/api/comics/$comicId/progress');
    return _parse(() {
      final data = envelope['data'];
      if (data is! Map ||
          data['comicId'] is! int ||
          data['comicId'] != comicId) {
        throw const FormatException('进度版本漫画不匹配');
      }
      final revision = data['revision'];
      if (revision is! int || revision < 0 || revision > 4294967295) {
        throw const FormatException('无效的进度版本');
      }
      return revision;
    });
  }

  Future<void> updateProgress({
    required int comicId,
    required int chapterId,
    required int pageNumber,
    required int expectedRevision,
  }) async {
    final envelope = await _request(
      'PUT',
      '/api/comics/$comicId/progress',
      body: {
        'chapterId': chapterId,
        'pageNumber': pageNumber,
        'expectedRevision': expectedRevision,
      },
    );
    _parse(() {
      final data = envelope['data'];
      if (data is! Map ||
          data['comicId'] is! int ||
          data['comicId'] != comicId ||
          data['chapterId'] is! int ||
          data['chapterId'] != chapterId ||
          data['pageNumber'] is! int ||
          data['pageNumber'] != pageNumber ||
          data['revision'] is! int ||
          data['revision'] != expectedRevision + 1 ||
          data['revision'] > 4294967295) {
        throw const FormatException('进度确认与提交内容不匹配');
      }
    });
  }

  Future<void> setFavorite(int comicId, bool favorited) async {
    await _request(
      favorited ? 'POST' : 'DELETE',
      '/api/comics/$comicId/favorite',
    );
  }

  Future<List<FavoriteAuthor>> getFavoriteAuthors() async {
    final data = await _request('GET', '/api/favorite-authors');
    return _parse(
      () => (data['data'] as List)
          .map((item) => FavoriteAuthor.fromJson(item))
          .toList(),
    );
  }

  Future<void> setAuthorFavorite(String author, bool favorited) async {
    await _request(
      favorited ? 'POST' : 'DELETE',
      '/api/favorite-authors',
      body: {'author': author},
    );
  }
}
