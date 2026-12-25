#import <Foundation/Foundation.h>
#import <Metal/Metal.h>
#import <objc/runtime.h>
/**
 * Only in the copy for the simulator. The game is made for the graphics driver of real iPhones, and Unity stops when the
 * one of the simulator refuses something.
 */
typedef id<MTLTexture> (*NewTexture)(id, SEL, MTLTextureDescriptor *);
static NewTexture newTexture;

static BOOL isDepth(MTLPixelFormat format) {
  switch (format) {
    case MTLPixelFormatDepth16Unorm:
    case MTLPixelFormatDepth32Float:
    case MTLPixelFormatStencil8:
    case MTLPixelFormatDepth32Float_Stencil8:
    case MTLPixelFormatX32_Stencil8:
      return YES;
    default:
      return NO;
  }
}

/** The simulator has no memoryless textures, and only takes depth and several samples in private memory. */
static id<MTLTexture> newPrivateTexture(id device, SEL _cmd, MTLTextureDescriptor *wanted) {
  MTLTextureDescriptor *possible = [wanted copy];
  if (wanted.storageMode == MTLStorageModeMemoryless || wanted.sampleCount > 1 || isDepth(wanted.pixelFormat))
    possible.storageMode = MTLStorageModePrivate;
  return newTexture(device, _cmd, possible);
}

/** Missing in the simulator. It only limits how often a picture is shown. */
static void presentAtOnce(id<MTLCommandBuffer> buffer, SEL _cmd, id<MTLDrawable> drawable, CFTimeInterval duration) {
  [buffer presentDrawable:drawable];
}

__attribute__((constructor)) static void adaptGraphics(void) {
  id<MTLDevice> device = MTLCreateSystemDefaultDevice();
  Method method = class_getInstanceMethod([device class], @selector(newTextureWithDescriptor:));
  newTexture = (NewTexture)method_setImplementation(method, (IMP)newPrivateTexture);
  Class buffer = [[[device newCommandQueue] commandBuffer] class];
  class_addMethod(buffer, sel_registerName("presentDrawable:afterMinimumDuration:"), (IMP)presentAtOnce, "v@:@d");
}
