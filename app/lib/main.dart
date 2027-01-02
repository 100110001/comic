import 'package:flutter/foundation.dart';
import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'platform.dart';
import 'providers/comics_providers.dart';
import 'providers/update_provider.dart';
import 'providers/server_provider.dart';
import 'providers/settings_provider.dart';
import 'screens/home_screen.dart';
import 'screens/mine_screen.dart';
import 'screens/settings_screen.dart';
import 'theme.dart';
import 'tray/close_to_tray.dart';
import 'widgets/pressable.dart';
import 'widgets/press_feedback.dart';
import 'widgets/reading_lists.dart';
import 'widgets/window_title_bar.dart';
import 'widgets/theme_fade.dart';
import 'widgets/app_update_gate.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  LicenseRegistry.addLicense(() async* {
    yield LicenseEntryWithLineBreaks(const [
      'Noto Sans SC',
    ], await rootBundle.loadString('assets/fonts/OFL.txt'));
  });
  await setupCloseToTray();
  final readerPreferences = await loadReaderPreferences();
  final themeMode = await loadThemeMode();
  final closeToTray = await loadCloseToTray();
  final serverUrl = await loadServerUrl();
  runApp(
    ProviderScope(
      overrides: [
        readerPreferencesProvider.overrideWith(
          () => ReaderPreferencesNotifier(initial: readerPreferences),
        ),
        themeModeProvider.overrideWith(
          () => ThemeModeNotifier(initial: themeMode),
        ),
        closeToTrayProvider.overrideWith(
          () => CloseToTrayNotifier(initial: closeToTray),
        ),
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: serverUrl),
        ),
      ],
      child: const ComicApp(),
    ),
  );
}

final _navigatorKey = GlobalKey<NavigatorState>();

class ComicApp extends ConsumerStatefulWidget {
  const ComicApp({super.key});

  @override
  ConsumerState<ComicApp> createState() => _ComicAppState();
}

class _ComicAppState extends ConsumerState<ComicApp> {
  final _light = buildAppTheme(Brightness.light);
  final _dark = buildAppTheme(Brightness.dark);

  @override
  Widget build(BuildContext context) {
    final themeMode = ref.watch(themeModeProvider);
    return MaterialApp(
      title: 'Comic',
      locale: const Locale('zh', 'CN'),
      supportedLocales: const [Locale('zh', 'CN')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
      debugShowCheckedModeBanner: false,
      navigatorKey: _navigatorKey,
      theme: _light,
      darkTheme: _dark,
      // 主题只更新一次，淡出旧画面时无需逐帧重建书库。
      themeAnimationStyle: AnimationStyle.noAnimation,
      themeMode: themeMode,
      builder: (context, child) {
        final content = isWindowsPlatform
            ? Column(
                children: [
                  const WindowTitleBar(),
                  Expanded(child: AppUpdateGate(child: child!)),
                ],
              )
            : AppUpdateGate(child: child!);
        final page = Listener(
          behavior: HitTestBehavior.translucent,
          // 鼠标侧键（后退键）触发页面返回
          onPointerDown: (event) {
            final update = ref.read(appUpdateProvider);
            if (!update.required &&
                !update.startupPending &&
                !(update.available && !update.dismissed) &&
                event.buttons & kBackMouseButton != 0) {
              _navigatorKey.currentState?.maybePop();
            }
          },
          child: kReleaseMode
              ? content
              : Stack(
                  fit: StackFit.expand,
                  children: [
                    content,
                    Positioned.fill(
                      child: IgnorePointer(
                        child: SafeArea(
                          child: Banner(
                            message: 'DEVELOP',
                            location: BannerLocation.topStart,
                            color: context.appColors.accent,
                            textStyle: TextStyle(
                              color: Theme.of(context).colorScheme.onPrimary,
                              fontSize: 10,
                              fontFamily: appFontFamily,
                              fontWeight: FontWeight.w600,
                              height: 1,
                            ),
                            child: const SizedBox.expand(),
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
        );
        // 窄窗口也遵循桌面策略。手机接入鼠标时同样不弹出悬停提示。
        final contentWithTheme = ThemeFade(child: page);
        if (!isMobilePlatform) {
          return TooltipVisibility(visible: false, child: contentWithTheme);
        }
        final mouse = WidgetsBinding.instance.mouseTracker;
        return ListenableBuilder(
          listenable: mouse,
          child: contentWithTheme,
          builder: (context, child) => TooltipVisibility(
            visible: !mouse.mouseIsConnected,
            child: child!,
          ),
        );
      },
      home: const _AdaptiveShell(),
    );
  }
}

/// 按窗口宽度选择桌面壳或手机壳，窗口尺寸变化时自动切换。
class _AdaptiveShell extends StatefulWidget {
  const _AdaptiveShell();

  @override
  State<_AdaptiveShell> createState() => _AdaptiveShellState();
}

class _AdaptiveShellState extends State<_AdaptiveShell> {
  // 跨断点复用同一个首页，保留输入框、查询会话与滚动控制器。
  final _homeKey = GlobalKey();

  @override
  Widget build(BuildContext context) {
    final width = MediaQuery.of(context).size.width;
    return isDesktopAt(width)
        ? DesktopShell(homeKey: _homeKey)
        : MobileShell(homeKey: _homeKey);
  }
}

/// 手机壳：底部首页、我的、设置。
class MobileShell extends ConsumerStatefulWidget {
  const MobileShell({super.key, this.homeKey});
  final Key? homeKey;

  @override
  ConsumerState<MobileShell> createState() => _MobileShellState();
}

class _MobileShellState extends ConsumerState<MobileShell> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    ref.listen(libraryNavigationProvider, (_, _) => setState(() => _index = 0));
    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: [
          HomeScreen(key: widget.homeKey),
          const MineScreen(),
          const SettingsScreen(),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        overlayColor: const WidgetStatePropertyAll(Colors.transparent),
        selectedIndex: _index,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: const [
          PressFeedback(
            child: NavigationDestination(
              icon: Icon(Icons.menu_book_outlined),
              selectedIcon: Icon(Icons.menu_book),
              label: '首页',
            ),
          ),
          PressFeedback(
            child: NavigationDestination(
              icon: Icon(Icons.person_outline),
              selectedIcon: Icon(Icons.person),
              label: '我的',
            ),
          ),
          PressFeedback(
            child: NavigationDestination(
              icon: Icon(Icons.settings_outlined),
              selectedIcon: Icon(Icons.settings),
              label: '设置',
            ),
          ),
        ],
      ),
    );
  }
}

/// 桌面壳：左侧边栏（首页/最近阅读/收藏/收藏作者）+ 内容区。
class DesktopShell extends ConsumerStatefulWidget {
  const DesktopShell({super.key, this.homeKey});
  final Key? homeKey;

  @override
  ConsumerState<DesktopShell> createState() => _DesktopShellState();
}

class _DesktopShellState extends ConsumerState<DesktopShell>
    with SingleTickerProviderStateMixin {
  int _index = 0;
  late final AnimationController _transition = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 220),
    value: 1,
  );

  @override
  void dispose() {
    _transition.dispose();
    super.dispose();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) _transition.value = 1;
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(libraryNavigationProvider, (_, _) => setState(() => _index = 0));
    return Scaffold(
      backgroundColor: context.appColors.navBg,
      body: Row(
        children: [
          _DesktopSidebar(
            selectedIndex: _index,
            onSelect: (i) {
              if (_index != i) {
                setState(() => _index = i);
                if (MediaQuery.disableAnimationsOf(context)) {
                  _transition.value = 1;
                } else {
                  _transition.forward(from: 0);
                }
              }
              // 切换侧栏入口时后台刷新对应列表
              switch (i) {
                case 1:
                  ref.invalidate(recentReadingProvider);
                  break;
                case 2:
                  ref.invalidate(favoritesProvider);
                  break;
                case 3:
                  ref.invalidate(favoriteAuthorsProvider);
                  break;
              }
            },
          ),
          Expanded(
            child: _DesktopContent(
              child: AnimatedBuilder(
                animation: _transition,
                builder: (context, child) {
                  final value = Curves.easeOutCubic.transform(
                    _transition.value,
                  );
                  return Opacity(
                    opacity: value,
                    child: Transform.translate(
                      offset: Offset(0, 6 * (1 - value)),
                      child: child,
                    ),
                  );
                },
                child: IndexedStack(
                  index: _index,
                  children: [
                    HomeScreen(key: widget.homeKey),
                    for (final list in const [
                      RecentReadingList(),
                      FavoritesList(),
                      FavoriteAuthorsList(),
                    ])
                      Padding(
                        padding: const EdgeInsets.only(top: AppSpacing.md),
                        child: list,
                      ),
                    const SettingsScreen(),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// 外框固定在页面切换动画之外，滚动内容裁切在圆角内。
class _DesktopContent extends StatelessWidget {
  const _DesktopContent({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return Padding(
      padding: EdgeInsets.only(
        top: isWindowsPlatform ? 0 : AppSpacing.xs,
        right: AppSpacing.xs,
        bottom: AppSpacing.xs,
      ),
      child: Material(
        color: c.bg,
        shape: RoundedRectangleBorder(
          side: BorderSide(color: c.border),
          borderRadius: BorderRadius.circular(kRadiusWorkspace),
        ),
        clipBehavior: Clip.antiAlias,
        child: child,
      ),
    );
  }
}

/// 主侧栏导航项（不含底部固定的"设置"）。
const _mainNavItems = [
  (icon: Icons.menu_book_outlined, selectedIcon: Icons.menu_book, label: '首页'),
  (icon: Icons.history, selectedIcon: Icons.history, label: '最近阅读'),
  (icon: Icons.favorite_border, selectedIcon: Icons.favorite, label: '收藏'),
  (icon: Icons.star_border, selectedIcon: Icons.star, label: '收藏作者'),
];

/// 桌面左侧导航：图标+文字列表式，选中强调色淡底，悬停浅底，"设置"固定底部。
class _DesktopSidebar extends StatelessWidget {
  final int selectedIndex;
  final ValueChanged<int> onSelect;

  const _DesktopSidebar({required this.selectedIndex, required this.onSelect});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 216,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (!isWindowsPlatform)
            const Padding(
              padding: EdgeInsets.fromLTRB(16, kReleaseMode ? 16 : 32, 16, 16),
              child: ComicBrand(),
            ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.all(AppSpacing.xs),
              children: [
                for (var i = 0; i < _mainNavItems.length; i++) ...[
                  if (i > 0) const SizedBox(height: AppSpacing.xxs),
                  _SideNavItem(
                    icon: _mainNavItems[i].icon,
                    selectedIcon: _mainNavItems[i].selectedIcon,
                    label: _mainNavItems[i].label,
                    selected: selectedIndex == i,
                    onTap: () => onSelect(i),
                  ),
                ],
              ],
            ),
          ),
          const Divider(height: 1, indent: 12, endIndent: 12),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.xs,
              AppSpacing.xxs,
              AppSpacing.xs,
              AppSpacing.xs,
            ),
            child: _SideNavItem(
              icon: Icons.settings_outlined,
              selectedIcon: Icons.settings,
              label: '设置',
              selected: selectedIndex == _mainNavItems.length,
              onTap: () => onSelect(_mainNavItems.length),
            ),
          ),
        ],
      ),
    );
  }
}

class _SideNavItem extends StatefulWidget {
  final IconData icon;
  final IconData selectedIcon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _SideNavItem({
    required this.icon,
    required this.selectedIcon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  State<_SideNavItem> createState() => _SideNavItemState();
}

class _SideNavItemState extends State<_SideNavItem> {
  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final selected = widget.selected;
    final fg = selected ? c.text1 : c.text2;
    return Semantics(
      button: true,
      selected: selected,
      child: Pressable(
        onTap: widget.onTap,
        hoverColor: selected
            ? Colors.transparent
            : c.text1.withValues(alpha: 0.05),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOut,
          decoration: BoxDecoration(
            color: selected ? c.surface2 : Colors.transparent,
            borderRadius: BorderRadius.circular(kRadiusButton),
          ),
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.xs,
              vertical: AppSpacing.xs,
            ),
            child: Row(
              children: [
                Icon(
                  selected ? widget.selectedIcon : widget.icon,
                  size: 20,
                  color: switch (widget.selectedIcon) {
                    Icons.favorite => c.favorite,
                    Icons.star => c.star,
                    _ => fg,
                  },
                ),
                const SizedBox(width: AppSpacing.xs),
                Expanded(
                  child: Text(
                    widget.label,
                    style: TextStyle(
                      color: fg,
                      fontSize: 16,
                      fontWeight: selected ? FontWeight.w500 : FontWeight.w400,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
