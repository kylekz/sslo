#import <UIKit/UIKit.h>
#import <objc/runtime.h>
/**
 * iOS closes apps that say they were built with the iOS 27 SDK unless they use scenes, which this version of Unity predates.
 * Unity expects its scene to exist when it starts, but UIKit connects it afterwards. So this holds back Unity's startup
 * until the scene is active, and passes on the lifecycle calls that UIKit no longer makes.
 */
typedef BOOL (*Launch)(id, SEL, UIApplication *, NSDictionary *);
static Launch startUnity;
static id controller;
static NSDictionary *launchOptions;

static BOOL holdLaunch(id self, SEL _cmd, UIApplication *application, NSDictionary *options) {
  controller = self;
  launchOptions = options;
  return YES;
}

/**
 * The game centres its layout between the side margins, but sizes dialogs for the whole width.
 * The iPhone Duo's camera adds a margin on one side only, which pushes dialogs off the other edge.
 */
static UIEdgeInsets evenMargins(UIView *self, SEL _cmd) {
  typedef UIEdgeInsets (*Insets)(id, SEL);
  UIEdgeInsets insets = ((Insets)class_getMethodImplementation(UIView.class, _cmd))(self, _cmd);
  if (insets.left != insets.right) insets.left = insets.right = 0;
  return insets;
}

typedef void (*Transition)(id, SEL, UIViewController *);
static Transition transition;

/**
 * Unity swaps its view controller when the game locks or unlocks rotation, and resizes the window to UIScreen.mainScreen.
 * On an open iPhone Duo that is still the size of the outer screen.
 */
static void transitionAtSceneSize(id self, SEL _cmd, UIViewController *next) {
  transition(self, _cmd, next);
  UIWindow *window = UIApplication.sharedApplication.delegate.window;
  if (window.windowScene == nil) return;
  window.frame = window.windowScene.coordinateSpace.bounds;
  window.rootViewController.view.frame = window.bounds;
}

@interface SceneAdapter : UIResponder <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation SceneAdapter
+ (void)load {
  Class unity = objc_getClass("UnityAppController");
  transition = (Transition)method_setImplementation(class_getInstanceMethod(unity, sel_registerName("transitionToViewController:")), (IMP)transitionAtSceneSize);
  Method launch = class_getInstanceMethod(unity, @selector(application:didFinishLaunchingWithOptions:));
  class_addMethod(objc_getClass("UnityView"), @selector(safeAreaInsets), (IMP)evenMargins, method_getTypeEncoding(class_getInstanceMethod(UIView.class, @selector(safeAreaInsets))));
  startUnity = (Launch)method_setImplementation(launch, (IMP)holdLaunch);
}
- (void)sceneDidBecomeActive:(UIScene *)scene {
  UIApplication *application = UIApplication.sharedApplication;
  if (self.window == nil) {
    startUnity(controller, @selector(application:didFinishLaunchingWithOptions:), application, launchOptions);
    self.window = application.delegate.window;
    if (self.window.windowScene != scene) self.window.windowScene = (UIWindowScene *)scene;
    [self.window makeKeyAndVisible];
  }
  [application.delegate applicationDidBecomeActive:application];
}
- (void)sceneWillResignActive:(UIScene *)scene { if (self.window) [UIApplication.sharedApplication.delegate applicationWillResignActive:UIApplication.sharedApplication]; }
- (void)sceneWillEnterForeground:(UIScene *)scene { if (self.window) [UIApplication.sharedApplication.delegate applicationWillEnterForeground:UIApplication.sharedApplication]; }
- (void)sceneDidEnterBackground:(UIScene *)scene { if (self.window) [UIApplication.sharedApplication.delegate applicationDidEnterBackground:UIApplication.sharedApplication]; }
@end
