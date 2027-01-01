import 'dart:convert';

import 'package:comic/system_version.dart';

import 'dart:async';

import 'package:comic/services/api_client.dart';
import 'package:comic/utils/user_error.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  ApiClient clientWith(
    Future<http.Response> Function(http.Request) handler, {
    Duration timeout = const Duration(seconds: 1),
  }) => ApiClient(
    baseUrl: 'http://example.test',
    generation: 1,
    client: MockClient(handler),
    timeout: timeout,
  );

  test('接口按 UTF-8 读取，调试日志显示查询原文且不改变请求', () async {
    final lines = <String?>[];
    final previous = debugPrint;
    addTearDown(() => debugPrint = previous);
    debugPrint = (message, {wrapWidth}) => lines.add(message);
    const keyword = '春日 漫画+%20&\n\u001b';
    final api = clientWith((request) async {
      expect(request.url.queryParameters['keyword'], keyword);
      expect(request.url.queryParameters['author'], '作家あ');
      expect(request.url.query, contains('%E6%98%A5'));
      return http.Response.bytes(
        utf8.encode('{"code":0,"data":[{"id":1,"title":"第1話"}],"total":1}'),
        200,
        headers: {'content-type': 'application/json; charset=iso-8859-1'},
      );
    });
    final page = await api.getComics(keyword: keyword, author: '作家あ');
    expect(page.list.single.title, '第1話');
    final log = lines.single!;
    expect(log, contains('春日 漫画+%20'));
    expect(log, contains('作家あ'));
    expect(log, isNot(contains('example.test')));
    expect(log, isNot(contains('\n')));
    expect(log, isNot(contains('\u001b')));
  });

  test('错误响应忽略错误字符集，非法字节仍保留 HTTP 错误分类', () async {
    for (final bytes in [
      utf8.encode('{"message":"书库忙"}'),
      [255],
    ]) {
      final api = clientWith((_) async => http.Response.bytes(bytes, 503));
      await expectLater(
        api.getComics(),
        throwsA(
          isA<UserVisibleException>()
              .having((e) => e.kind, '类型', UserErrorKind.server)
              .having(
                (e) => e.message,
                '消息',
                contains(bytes.length == 1 ? '503' : '书库忙'),
              ),
        ),
      );
    }
  });

  test('仅在原图和请求页均一致时接受补页后的校正页码', () async {
    var requested = 2;
    final api = clientWith(
      (_) async => http.Response(
        jsonEncode({
          'code': 0,
          'data': {
            'comicId': 1,
            'chapterId': 5,
            'pageNumber': 3,
            'imageId': 4,
            'requestedPageNumber': requested,
            'revision': 8,
          },
        }),
        200,
      ),
    );
    Future<void> save() => api.updateProgress(
      comicId: 1,
      chapterId: 5,
      pageNumber: 2,
      imageId: 4,
      expectedRevision: 7,
    );
    await save();
    requested = 1;
    await expectLater(save(), throwsA(isA<UserVisibleException>()));
  });

  test('前后端分别检查门槛，旧后端仅在没有最低要求时放行', () {
    const data = {'version': '1.2.10', 'minimumSupportedVersion': '1.2.3'};
    checkServerVersion(data, '1.2.3', '1.2.2');
    checkServerVersion({}, '1.2.3', '0.0.0');
    expect(
      () => checkServerVersion(data, '1.2.2', '0.0.0'),
      throwsA(predicate((e) => e.toString().contains('升级客户端'))),
    );
    expect(
      () => checkServerVersion(data, '2.0.0', '1.2.11'),
      throwsA(predicate((e) => e.toString().contains('升级后端'))),
    );
    expect(
      () => checkServerVersion({}, '2.0.0', '1.0.0'),
      throwsA(isA<UserVisibleException>()),
    );
    expect(
      () => checkServerVersion({'version': '1.0.0'}, '2.0.0', '0.0.0'),
      throwsA(isA<UserVisibleException>()),
    );
  });

  test('同会话共享健康检查，不兼容时业务请求不会发出，重试恢复', () async {
    var compatible = false;
    var updates = 0;
    final paths = <String>[];
    final client = ApiClient(
      baseUrl: 'http://example.test',
      generation: 1,
      verifyServer: true,
      onClientOutdated: () => updates++,
      client: MockClient((request) async {
        paths.add(request.url.path);
        expect(request.headers['X-Comic-Version'], systemVersion);
        expect(
          request.headers['X-Comic-Minimum-Version'],
          minimumSupportedVersion,
        );
        final data = request.url.path == '/api/health'
            ? {
                'status': 'ok',
                'version': compatible ? systemVersion : '999999.0.0',
                'minimumSupportedVersion': compatible
                    ? minimumSupportedVersion
                    : '999999.0.0',
              }
            : [];
        return http.Response(
          jsonEncode({'code': 0, 'data': data, 'total': 0}),
          200,
        );
      }),
    );
    await expectLater(
      Future.wait([client.getComics(), client.getComics(keyword: 'a')]),
      throwsA(isA<UserVisibleException>()),
    );
    expect(paths, ['/api/health']);
    expect(updates, 1);
    compatible = true;
    await client.getComics();
    await client.getComics();
    expect(paths, ['/api/health', '/api/health', '/api/comics', '/api/comics']);
  });

  test('写入遇到 412 后复核健康状态，不重放写入，不信任错误文案', () async {
    var checks = 0;
    var writes = 0;
    var updates = 0;
    final client = ApiClient(
      baseUrl: 'http://example.test',
      generation: 1,
      verifyServer: true,
      onClientOutdated: () => updates++,
      client: MockClient((request) async {
        if (request.url.path == '/api/health') {
          checks++;
          return http.Response(
            jsonEncode({
              'code': 0,
              'data': {
                'status': 'ok',
                'version': '999999.0.0',
                'minimumSupportedVersion': checks > 2 ? '999999.0.0' : '0.0.0',
              },
            }),
            200,
          );
        }
        expect(request.method, 'DELETE');
        expect(request.headers['X-Comic-Version'], systemVersion);
        expect(
          request.headers['X-Comic-Minimum-Version'],
          minimumSupportedVersion,
        );
        writes++;
        return http.Response.bytes(utf8.encode('{"message":"请升级客户端"}'), 412);
      }),
    );
    Future<void> reject() => expectLater(
      client.setFavorite(1, false),
      throwsA(isA<UserVisibleException>()),
    );
    await reject();
    expect((checks, writes, updates), (2, 1, 0));
    await reject();
    expect((checks, writes, updates), (3, 2, 1));
    await reject();
    expect(writes, 2);
  });

  test('后端过旧或响应无效不能触发客户端更新', () {
    for (final data in [
      {'version': '1.0.0', 'minimumSupportedVersion': '0.0.0'},
      {'version': '2.0.0', 'minimumSupportedVersion': '3.0.0'},
    ]) {
      expect(
        () => checkServerVersion(
          data,
          '2.0.0',
          '2.0.0',
          onClientOutdated: () => fail('不应检查客户端更新'),
        ),
        throwsA(isA<UserVisibleException>()),
      );
    }
  });

  test('相同在途查询共享网络请求，完成后可再次查询', () async {
    final responses = <Completer<http.Response>>[];
    final client = clientWith((_) {
      final response = Completer<http.Response>();
      responses.add(response);
      return response.future;
    });
    final first = client.getComics(keyword: '漫画');
    final duplicate = client.getComics(keyword: '漫画');
    final other = client.getComics(keyword: '其他');
    await Future<void>.delayed(Duration.zero);
    expect(responses, hasLength(2));
    for (final response in responses) {
      response.complete(http.Response('{"code":0,"data":[],"total":0}', 200));
    }
    await Future.wait([first, duplicate, other]);
    final refresh = client.getComics(keyword: '漫画');
    await Future<void>.delayed(Duration.zero);
    expect(responses, hasLength(3));
    responses.last.complete(
      http.Response('{"code":0,"data":[],"total":0}', 200),
    );
    await refresh;
  });

  test('共享请求失败后解除合并，不缓存失败', () async {
    var calls = 0;
    final response = Completer<http.Response>();
    final client = clientWith((_) {
      calls++;
      return calls == 1
          ? response.future
          : Future.value(http.Response('{"code":0,"data":[],"total":0}', 200));
    });
    final first = expectLater(
      client.getComics(),
      throwsA(isA<UserVisibleException>()),
    );
    final second = expectLater(
      client.getComics(),
      throwsA(isA<UserVisibleException>()),
    );
    response.complete(http.Response('error', 500));
    await Future.wait([first, second]);
    await client.getComics();
    expect(calls, 2);
  });

  test('变更前后隔离查询，旧请求完成不删除新请求', () async {
    final reads = <Completer<http.Response>>[];
    final write = Completer<http.Response>();
    final client = clientWith((request) {
      if (request.method != 'GET') return write.future;
      final response = Completer<http.Response>();
      reads.add(response);
      return response.future;
    });
    final before = client.getComics();
    final mutation = client.setFavorite(1, true);
    final during = client.getComics();
    await Future<void>.delayed(Duration.zero);
    expect(reads, hasLength(2));
    reads.first.complete(http.Response('{"code":0,"data":[],"total":0}', 200));
    await before;
    final duplicate = client.getComics();
    await Future<void>.delayed(Duration.zero);
    expect(reads, hasLength(2));
    write.complete(http.Response('{"code":0}', 200));
    await mutation;
    final after = client.getComics();
    await Future<void>.delayed(Duration.zero);
    expect(reads, hasLength(3));
    reads[1].complete(http.Response('{"code":0,"data":[],"total":0}', 200));
    reads[2].complete(http.Response('{"code":0,"data":[],"total":0}', 200));
    await Future.wait([during, duplicate, after]);
  });

  test('不同服务器会话不会共享在途查询', () async {
    var calls = 0;
    final response = Completer<http.Response>();
    Future<http.Response> handler(http.Request _) {
      calls++;
      return response.future;
    }

    final first = clientWith(handler).getComics();
    final second = clientWith(handler).getComics();
    await Future<void>.delayed(Duration.zero);
    expect(calls, 2);
    response.complete(http.Response('{"code":0,"data":[],"total":0}', 200));
    await Future.wait([first, second]);
  });

  test('拒绝无法识别的健康响应', () async {
    final client = clientWith(
      (_) async => http.Response('{"code":0,"data":{"status":"other"}}', 200),
    );
    await expectLater(
      client.testConnection(),
      throwsA(
        isA<UserVisibleException>().having(
          (error) => error.message,
          'message',
          '该地址不是可识别的漫画服务器',
        ),
      ),
    );
  });

  test('HTTP、业务与格式错误映射为可展示错误', () async {
    final httpError = clientWith(
      (_) async => http.Response(
        '{"message":"没有权限"}',
        403,
        headers: {'content-type': 'application/json; charset=utf-8'},
      ),
    );
    await expectLater(
      httpError.testConnection(),
      throwsA(
        isA<UserVisibleException>().having(
          (error) => error.message,
          'message',
          '没有权限',
        ),
      ),
    );

    final businessError = clientWith(
      (_) async => http.Response(
        '{"code":7,"message":"业务失败"}',
        200,
        headers: {'content-type': 'application/json; charset=utf-8'},
      ),
    );
    await expectLater(
      businessError.testConnection(),
      throwsA(
        isA<UserVisibleException>().having(
          (error) => error.message,
          'message',
          '业务失败',
        ),
      ),
    );

    final invalidJson = clientWith((_) async => http.Response('not-json', 200));
    await expectLater(
      invalidJson.testConnection(),
      throwsA(
        isA<UserVisibleException>().having(
          (error) => error.kind,
          'kind',
          UserErrorKind.invalidResponse,
        ),
      ),
    );
  });

  test('连接失败和超时使用稳定分类', () async {
    final connection = clientWith(
      (request) async => throw http.ClientException('refused', request.url),
    );
    await expectLater(
      connection.testConnection(),
      throwsA(
        isA<UserVisibleException>().having(
          (error) => error.kind,
          'kind',
          UserErrorKind.connection,
        ),
      ),
    );

    final timeout = clientWith(
      (_) => Completer<http.Response>().future,
      timeout: const Duration(milliseconds: 1),
    );
    await expectLater(
      timeout.testConnection(),
      throwsA(
        isA<UserVisibleException>().having(
          (error) => error.kind,
          'kind',
          UserErrorKind.timeout,
        ),
      ),
    );
  });
}
