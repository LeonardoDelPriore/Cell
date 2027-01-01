cmake_minimum_required(VERSION 3.19)
project(CellGenome VERSION 0.4.0 LANGUAGES C)
set(CMAKE_C_STANDARD 17)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_C_EXTENSIONS OFF)
if(MSVC)
  set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
  add_compile_options(/W4 /utf-8)
  add_compile_definitions(_CRT_SECURE_NO_WARNINGS)
else()
  add_compile_options(-Wall -Wextra -Wpedantic)
endif()

add_library(cell_imath STATIC imath/imath.c imath/imrat.c)
add_library(cell_genome STATIC device.c value.c codec.c compiler.c order.c transport.c machine.c numeric.c fitness_cpu.c)
target_link_libraries(cell_genome PRIVATE cell_imath)
if(NOT MSVC)
  target_link_libraries(cell_genome PRIVATE m)
endif()
install(FILES imath/LICENSE DESTINATION . RENAME LICENSE-imath.txt)
add_executable(cell04 main.c bridge.c)
if(WIN32)
  target_link_libraries(cell04 PRIVATE ws2_32 bcrypt)
endif()
target_link_libraries(cell04 PRIVATE cell_genome)

# This list also drives the side-by-side comparison with the Node reference.
get_filename_component(root "${CMAKE_CURRENT_SOURCE_DIR}/.." ABSOLUTE)
file(STRINGS "${CMAKE_CURRENT_SOURCE_DIR}/examples.txt" common_examples)
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS examples.txt)
install(TARGETS cell04 RUNTIME DESTINATION .)
install(FILES "${root}/LICENSE" "${root}/assets/logo.svg" DESTINATION .)
install(FILES QUICKSTART.md DESTINATION . RENAME README.md)
install(DIRECTORY "${root}/devices/" DESTINATION devices FILES_MATCHING PATTERN "*.cell")
install(FILES "${root}/library/VIDEO-TEXT.cell" "${root}/library/RasterizeText.cell"
              "${root}/library/system.cell" "${root}/library/Time.cell"
              "${root}/library/tzdata.json" "${root}/library/JsonDecode.cell"
              "${root}/library/JsonEncode.cell" DESTINATION library)
install(FILES "${root}/examples/json-storage.cell" "${root}/examples/json-storage.json" DESTINATION examples)
install(DIRECTORY examples/ DESTINATION examples FILES_MATCHING PATTERN "*.cell")
install(FILES "${root}/examples/contatore.cell" "${root}/examples/fattoriale.cell"
              "${root}/examples/orologio.cell" "${root}/examples/rna.cell" DESTINATION examples)
install(FILES "${root}/examples/brilla.cell" "${root}/examples/bridge.cell"
              "${root}/examples/clone-dream.cell" "${root}/examples/clone-input.cell"
              "${root}/examples/cicli-remoti.cell" "${root}/examples/kernel-remoti.cell" DESTINATION examples)
foreach(name IN LISTS common_examples)
  install(FILES "${root}/examples/${name}.cell" DESTINATION examples)
endforeach()

include(CTest)
if(BUILD_TESTING)
  add_executable(driver_led examples/driver-led.c)
  target_include_directories(driver_led PRIVATE .)
  target_link_libraries(driver_led PRIVATE cell_genome)
  add_test(NAME device_driver COMMAND driver_led WORKING_DIRECTORY "${root}")
  add_executable(cell_checks tests.c)
  target_link_libraries(cell_checks PRIVATE cell_genome)
  add_test(NAME genome COMMAND cell_checks WORKING_DIRECTORY "${root}")
  foreach(example IN LISTS common_examples ITEMS rna numeri precisione innesto-testa innesti-multipli trasporto-modulo)
    add_test(NAME "${example}" COMMAND "${CMAKE_COMMAND}"
      "-DCLI=$<TARGET_FILE:cell04>" "-DROOT=${root}" "-DEXAMPLE=${example}"
      -P "${CMAKE_CURRENT_SOURCE_DIR}/compare.cmake")
  endforeach()
endif()
