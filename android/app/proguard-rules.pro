# Preserve kotlinx.serialization metadata & API models
-keepattributes *Annotation*, InnerClasses, Signature
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** { *; }
-keepclasseswithmembers class in.govcareer.app.data.model.** { *; }
-keepclassmembers class in.govcareer.app.data.model.** {
    *** Companion;
}
-keepattributes RuntimeVisibleAnnotations, AnnotationDefault
