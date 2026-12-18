cmake_minimum_required(VERSION 3.22.1)

add_library(
    hearingassist-audio
    SHARED
    audio_engine.cpp
)

find_package(oboe REQUIRED CONFIG)

target_link_libraries(
    hearingassist-audio
    oboe::oboe
    log
)
