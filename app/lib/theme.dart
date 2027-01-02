import 'widgets/press_feedback.dart';
import 'platform.dart';

import 'package:material_ui/material_ui.dart';

// ---- 圆角令牌（浅/深共用） ----
const kRadiusSmall = 4.0;
const kRadiusThumb = 6.0;
const kRadiusButton = 6.0;
const kRadiusCard = 8.0;
const kRadiusComicCover = 10.0;
const kRadiusComicHover = 15.0;
const kRadiusFloat = 12.0;
const kRadiusWorkspace = 16.0;

const comicCoverDecoration = BoxDecoration(
  borderRadius: BorderRadius.all(Radius.circular(kRadiusComicCover)),
  boxShadow: [
    BoxShadow(color: Color(0x21060819), offset: Offset(0, 1), blurRadius: 2),
    BoxShadow(
      color: Color(0x42060819),
      offset: Offset(0, 5),
      blurRadius: 12,
      spreadRadius: -5,
    ),
  ],
);

/// 页面和控件共用的间距档位。
abstract final class AppSpacing {
  static const inset = 2.0;
  static const xxs = 4.0;
  static const tight = 6.0;
  static const xs = 8.0;
  static const sm = 12.0;
  static const md = 16.0;
  static const roomy = 20.0;
  static const lg = 24.0;
  static const xl = 32.0;
  static const xxl = 48.0;
}

/// 双套颜色令牌：组件通过 `context.appColors.*` 取色。
@immutable
class AppColors extends ThemeExtension<AppColors> {
  final Color bg;
  final Color surface1;
  final Color surface2;
  final Color segmentSelected;
  final Color border;
  final Color borderStrong;
  final Color accent;
  final Color text1;
  final Color text2;
  final Color favorite;
  final Color star;
  final Color readerBg;
  final Color readerBar;
  final Color navBg;

  const AppColors({
    required this.bg,
    required this.surface1,
    required this.surface2,
    required this.segmentSelected,
    required this.border,
    required this.borderStrong,
    required this.accent,
    required this.text1,
    required this.text2,
    required this.favorite,
    required this.star,
    required this.readerBg,
    required this.readerBar,
    required this.navBg,
  });

  static const dark = AppColors(
    bg: Color(0xFF202123),
    surface1: Color(0xFF28292C),
    surface2: Color(0xFF343539),
    segmentSelected: Color(0xFF494B50),
    border: Color(0xFF3D3F43),
    borderStrong: Color(0xFF56595F),
    accent: Color(0xFFE6E7E9),
    text1: Color(0xFFE6E7E9),
    text2: Color(0xFFAEB1B7),
    favorite: Color(0xFFFB7185),
    star: Color(0xFFFACC15),
    readerBg: Colors.black,
    readerBar: Color(0xFF18181B),
    navBg: Color(0xFF191A1C),
  );

  static const light = AppColors(
    bg: Color(0xFFEDEEF0),
    surface1: Color(0xFFF5F6F7),
    surface2: Color(0xFFD0D4D9),
    segmentSelected: Color(0xFFF5F6F7),
    border: Color(0xFFC9CDD2),
    borderStrong: Color(0xFFACB1B8),
    accent: Color(0xFF292B2F),
    text1: Color(0xFF292B2F),
    text2: Color(0xFF565B63),
    favorite: Color(0xFFE11D48),
    star: Color(0xFFA16207),
    readerBg: Color(0xFFf6f5f2),
    readerBar: Color(0xFFFFFFFF),
    navBg: Color(0xFFE1E3E6),
  );

  @override
  AppColors copyWith({
    Color? bg,
    Color? surface1,
    Color? surface2,
    Color? segmentSelected,
    Color? border,
    Color? borderStrong,
    Color? accent,
    Color? text1,
    Color? text2,
    Color? favorite,
    Color? star,
    Color? readerBg,
    Color? readerBar,
    Color? navBg,
  }) {
    return AppColors(
      bg: bg ?? this.bg,
      surface1: surface1 ?? this.surface1,
      surface2: surface2 ?? this.surface2,
      segmentSelected: segmentSelected ?? this.segmentSelected,
      border: border ?? this.border,
      borderStrong: borderStrong ?? this.borderStrong,
      accent: accent ?? this.accent,
      text1: text1 ?? this.text1,
      text2: text2 ?? this.text2,
      favorite: favorite ?? this.favorite,
      star: star ?? this.star,
      readerBg: readerBg ?? this.readerBg,
      readerBar: readerBar ?? this.readerBar,
      navBg: navBg ?? this.navBg,
    );
  }

  @override
  AppColors lerp(ThemeExtension<AppColors>? other, double t) {
    if (other is! AppColors) return this;
    return AppColors(
      bg: Color.lerp(bg, other.bg, t)!,
      surface1: Color.lerp(surface1, other.surface1, t)!,
      surface2: Color.lerp(surface2, other.surface2, t)!,
      segmentSelected: Color.lerp(segmentSelected, other.segmentSelected, t)!,
      border: Color.lerp(border, other.border, t)!,
      borderStrong: Color.lerp(borderStrong, other.borderStrong, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      text1: Color.lerp(text1, other.text1, t)!,
      text2: Color.lerp(text2, other.text2, t)!,
      favorite: Color.lerp(favorite, other.favorite, t)!,
      star: Color.lerp(star, other.star, t)!,
      readerBg: Color.lerp(readerBg, other.readerBg, t)!,
      readerBar: Color.lerp(readerBar, other.readerBar, t)!,
      navBg: Color.lerp(navBg, other.navBg, t)!,
    );
  }
}

extension AppColorsContext on BuildContext {
  AppColors get appColors => Theme.of(this).extension<AppColors>()!;
}

abstract final class ControlSize {
  static const height = 32.0;
  static const segment = height - 2 * AppSpacing.inset;
  static const row = 40.0;
  static const switchWidth = 40.0;
  static const switchHeight = 24.0;
  static const switchThumb = switchHeight - 2 * AppSpacing.inset;
  static const button = Size(48, height);
  static const icon = 16.0;
  static const actionIcon = 20.0;
  static const controlPadding = EdgeInsets.symmetric(
    horizontal: AppSpacing.sm,
    vertical: AppSpacing.xxs,
  );

  /// 阅读面板的图标按钮与单行输入框同高，手机横向保留 48。
  static ButtonStyle inlineIcon(BuildContext context) => IconButton.styleFrom(
    minimumSize: isDesktopAt(MediaQuery.sizeOf(context).width)
        ? const Size.square(height)
        : button,
    tapTargetSize: MaterialTapTargetSize.shrinkWrap,
  );

  static BoxConstraints inputConstraints(
    BuildContext context,
    double fontSize,
  ) {
    final lineHeight = MediaQuery.textScalerOf(context).scale(fontSize) * 1.5;

    return BoxConstraints.tightFor(
      height: (lineHeight + controlPadding.vertical).clamp(
        height,
        double.infinity,
      ),
    );
  }
}

/// 使用独立的字体族名，避免系统安装的同名字体影响字重匹配。
const appFontFamily = 'ComicNotoSansSC';

/// 全 App 主题：按亮度构建浅/深两套外观。
ThemeData buildAppTheme(Brightness brightness) {
  final c = brightness == Brightness.dark ? AppColors.dark : AppColors.light;
  // 内置字体缺字时再尝试系统中文和日文字体。
  const cjkFallback = <String>[
    'Microsoft YaHei',
    'PingFang SC',
    'Noto Sans CJK SC',
    'Source Han Sans SC',
    'Yu Gothic UI',
    'Hiragino Sans',
    'Noto Sans CJK JP',
    'sans-serif',
  ];
  final scheme = ColorScheme(
    brightness: brightness,
    primary: c.accent,
    onPrimary: c.surface1,
    secondary: c.accent,
    onSecondary: c.surface1,
    secondaryContainer: c.surface2,
    onSecondaryContainer: c.text1,
    surface: c.bg,
    onSurface: c.text1,
    onSurfaceVariant: c.text2,
    outline: c.border,
    error: brightness == Brightness.dark
        ? const Color(0xFFF87171)
        : const Color(0xFFDC2626),
    onError: brightness == Brightness.dark ? Colors.black : Colors.white,
  );
  final textTheme = TextTheme(
    displayLarge: const TextStyle(fontSize: 56),
    displayMedium: const TextStyle(fontSize: 44),
    displaySmall: const TextStyle(fontSize: 36),
    headlineLarge: const TextStyle(fontSize: 32),
    headlineMedium: const TextStyle(fontSize: 28),
    headlineSmall: const TextStyle(fontSize: 24),
    titleSmall: const TextStyle(fontSize: 14),
    titleLarge: TextStyle(
      fontSize: 24,
      fontWeight: FontWeight.w600,
      color: c.text1,
      letterSpacing: 0,
    ),
    titleMedium: TextStyle(
      fontSize: 18,
      fontWeight: FontWeight.w500,
      color: c.text1,
    ),
    bodyLarge: TextStyle(height: 1.5, fontSize: 16, color: c.text1),
    bodyMedium: TextStyle(height: 1.5, fontSize: 16, color: c.text1),
    bodySmall: TextStyle(height: 1.5, fontSize: 14, color: c.text2),
    labelLarge: TextStyle(
      fontSize: 16,
      fontWeight: FontWeight.w500,
      color: c.text1,
    ),
    labelMedium: TextStyle(
      fontSize: 14,
      fontWeight: FontWeight.w500,
      color: c.text1,
    ),
    labelSmall: TextStyle(fontSize: 14, color: c.text2, letterSpacing: 0),
  ).apply(fontFamily: appFontFamily, fontFamilyFallback: cjkFallback);

  final buttonOverlay = WidgetStateProperty.resolveWith<Color?>((states) {
    if (states.contains(WidgetState.focused)) {
      return c.accent.withValues(alpha: .12);
    }
    if (states.contains(WidgetState.hovered)) {
      return c.accent.withValues(alpha: .10);
    }
    return Colors.transparent;
  });
  return ThemeData(
    useMaterial3: true,
    fontFamily: appFontFamily,
    fontFamilyFallback: cjkFallback,
    brightness: brightness,
    colorScheme: scheme,
    scaffoldBackgroundColor: c.bg,
    textTheme: textTheme,
    extensions: [c],
    appBarTheme: AppBarTheme(
      backgroundColor: c.bg,
      foregroundColor: c.text1,
      elevation: 0,
      scrolledUnderElevation: 0,
      surfaceTintColor: Colors.transparent,
      iconTheme: IconThemeData(color: c.text1),
      titleTextStyle: TextStyle(
        color: c.text1,
        fontSize: 20,
        fontWeight: FontWeight.w600,
        fontFamily: appFontFamily,
        fontFamilyFallback: cjkFallback,
      ),
      centerTitle: false,
    ),
    cardTheme: CardThemeData(
      color: c.surface1,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusCard),
        side: BorderSide(color: c.border),
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: c.navBg,
      indicatorColor: c.surface2,
      elevation: 0,
      height: 80,
      labelTextStyle: WidgetStateProperty.resolveWith(
        (states) => TextStyle(
          fontSize: 14,
          fontFamily: appFontFamily,
          fontWeight: states.contains(WidgetState.selected)
              ? FontWeight.w600
              : FontWeight.w400,
          color: states.contains(WidgetState.selected) ? c.text1 : c.text2,
          fontFamilyFallback: cjkFallback,
        ),
      ),
      iconTheme: WidgetStateProperty.resolveWith(
        (states) => IconThemeData(
          color: states.contains(WidgetState.selected) ? c.text1 : c.text2,
        ),
      ),
    ),
    listTileTheme: ListTileThemeData(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style:
          FilledButton.styleFrom(
            backgroundColor: c.accent,
            foregroundColor: scheme.onPrimary,
            minimumSize: ControlSize.button,
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            visualDensity: VisualDensity.standard,
            padding: ControlSize.controlPadding,
            textStyle: textTheme.labelMedium,
            iconSize: ControlSize.icon,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(kRadiusButton),
            ),
          ).copyWith(
            overlayColor: buttonOverlay,
            animationDuration: const Duration(milliseconds: 150),
          ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: c.text1,
        backgroundColor: c.surface2,
        side: BorderSide(color: c.border),
        minimumSize: ControlSize.button,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        visualDensity: VisualDensity.standard,
        padding: ControlSize.controlPadding,
        textStyle: textTheme.labelMedium,
        iconSize: ControlSize.icon,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(kRadiusButton),
        ),
      ).copyWith(overlayColor: buttonOverlay),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        minimumSize: ControlSize.button,
        tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        visualDensity: VisualDensity.standard,
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        foregroundColor: c.accent,
        textStyle: textTheme.labelMedium,
        iconSize: ControlSize.icon,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(kRadiusButton),
        ),
      ).copyWith(overlayColor: buttonOverlay),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: c.surface1,
      surfaceTintColor: Colors.transparent,
      elevation: 4,
      textStyle: textTheme.bodyMedium,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusCard),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: c.surface1,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: textTheme.titleMedium,
      contentTextStyle: textTheme.bodyMedium,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusFloat),
        side: BorderSide(color: c.border),
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: c.surface1,
      modalBackgroundColor: c.surface1,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      modalElevation: 0,
      showDragHandle: true,
      dragHandleColor: c.text2.withValues(alpha: 0.35),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(kRadiusFloat)),
      ),
    ),
    drawerTheme: DrawerThemeData(
      backgroundColor: c.surface1,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      shape: const RoundedRectangleBorder(),
    ),
    tooltipTheme: TooltipThemeData(
      decoration: BoxDecoration(
        color: c.text1,
        borderRadius: BorderRadius.circular(kRadiusSmall),
      ),
      textStyle: textTheme.bodySmall?.copyWith(color: c.bg),
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: c.surface1,
      hintStyle: TextStyle(color: c.text2),
      contentPadding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.md,
        vertical: AppSpacing.sm,
      ),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
        borderSide: BorderSide(color: c.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
        borderSide: BorderSide(color: c.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
        borderSide: BorderSide(color: c.accent, width: 1.5),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: c.surface2,
      selectedColor: c.surface1,
      side: BorderSide.none,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusSmall),
      ),
      labelStyle: TextStyle(
        color: c.text2,
        fontSize: 14,
        fontFamily: appFontFamily,
        fontFamilyFallback: cjkFallback,
      ),
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 8),
      showCheckmark: false,
    ),
    sliderTheme: SliderThemeData(
      trackHeight: 3,
      activeTrackColor: c.accent,
      inactiveTrackColor: c.border,
      thumbColor: c.accent,
      overlayColor: c.accent.withValues(alpha: 0.12),
      thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 6),
      overlayShape: const RoundSliderOverlayShape(overlayRadius: 14),
    ),
    navigationRailTheme: NavigationRailThemeData(
      backgroundColor: c.navBg,
      indicatorColor: c.surface2,
      selectedIconTheme: IconThemeData(color: c.text1),
      unselectedIconTheme: IconThemeData(color: c.text2),
      selectedLabelTextStyle: TextStyle(color: c.text1, fontSize: 14),
      unselectedLabelTextStyle: TextStyle(color: c.text2, fontSize: 14),
      labelType: NavigationRailLabelType.all,
    ),
    bottomNavigationBarTheme: BottomNavigationBarThemeData(
      backgroundColor: c.surface1,
      selectedItemColor: c.accent,
      unselectedItemColor: c.text2,
      type: BottomNavigationBarType.fixed,
      elevation: 0,
    ),
    tabBarTheme: TabBarThemeData(
      labelColor: c.text1,
      unselectedLabelColor: c.text2,
      indicatorColor: c.text1,
      dividerColor: Colors.transparent,
      labelStyle: textTheme.labelLarge,
      unselectedLabelStyle: textTheme.bodyMedium,
    ),
    dividerTheme: DividerThemeData(
      color: c.borderStrong,
      thickness: 1,
      space: 1,
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: c.surface2,
      contentTextStyle: TextStyle(color: c.text1),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusButton),
      ),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(color: c.accent),
    iconButtonTheme: IconButtonThemeData(
      style:
          IconButton.styleFrom(
            iconSize: ControlSize.actionIcon,
            padding: const EdgeInsets.all(AppSpacing.tight),
            visualDensity: VisualDensity.standard,
            minimumSize: const Size.square(ControlSize.height),
            hoverColor: c.accent.withValues(alpha: 0.12),
            highlightColor: Colors.transparent,
          ).copyWith(
            backgroundBuilder: (context, states, child) => PressFeedback(
              enabled: !states.contains(WidgetState.disabled),
              scale: .86,
              child: child!,
            ),
          ),
    ),
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.windows: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.iOS: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.macOS: FadeForwardsPageTransitionsBuilder(),
        TargetPlatform.linux: FadeForwardsPageTransitionsBuilder(),
      },
    ),
    scrollbarTheme: ScrollbarThemeData(
      thickness: const WidgetStatePropertyAll(8),
      thumbColor: WidgetStatePropertyAll(c.text2.withValues(alpha: 0.3)),
      radius: const Radius.circular(4),
    ),
    hoverColor: c.accent.withValues(alpha: 0.08),
    splashFactory: NoSplash.splashFactory,
    splashColor: Colors.transparent,
    highlightColor: Colors.transparent,
  );
}
