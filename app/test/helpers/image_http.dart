import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

class ImageHttpOverrides extends HttpOverrides {
  ImageHttpOverrides({this.defaultImage});

  final Uint8List? defaultImage;
  final images = <String, Uint8List>{};
  final requests = <String, int>{};
  final failures = <String>{};
  final failOnce = <String>{};
  final delays = <String, Completer<void>>{};

  @override
  HttpClient createHttpClient(SecurityContext? context) => _Client(this);
}

class _Client implements HttpClient {
  _Client(this.fixture);
  final ImageHttpOverrides fixture;
  @override
  bool autoUncompress = true;
  @override
  Future<HttpClientRequest> getUrl(Uri url) async =>
      _Request(fixture, url.toString());
  @override
  void close({bool force = false}) {}
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _Request implements HttpClientRequest {
  _Request(this.fixture, this.url);
  final ImageHttpOverrides fixture;
  final String url;
  @override
  final HttpHeaders headers = _Headers();
  @override
  Future<HttpClientResponse> close() async {
    fixture.requests.update(url, (n) => n + 1, ifAbsent: () => 1);
    await fixture.delays[url]?.future;
    final fail = fixture.failures.contains(url) || fixture.failOnce.remove(url);
    return _Response(
      fixture.images[url] ?? fixture.defaultImage ?? Uint8List(0),
      fail ? 503 : 200,
    );
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _Headers implements HttpHeaders {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _Response extends Stream<List<int>> implements HttpClientResponse {
  _Response(this.bytes, this.statusCode);
  final Uint8List bytes;
  @override
  final int statusCode;
  @override
  int get contentLength => bytes.length;
  @override
  HttpClientResponseCompressionState get compressionState =>
      HttpClientResponseCompressionState.notCompressed;
  @override
  StreamSubscription<List<int>> listen(
    void Function(List<int>)? onData, {
    Function? onError,
    void Function()? onDone,
    bool? cancelOnError,
  }) => Stream<List<int>>.value(bytes).listen(
    onData,
    onError: onError,
    onDone: onDone,
    cancelOnError: cancelOnError,
  );
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}
