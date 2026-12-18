cmake_minimum_required(VERSION 3.13)

project(appmodules)

set(CMAKE_OBJECT_PATH_MAX 200 CACHE STRING "Maximum object path length" FORCE)

include(${REACT_ANDROID_DIR}/cmake-utils/ReactNative-application.cmake)

add_subdirectory(audio-engine)